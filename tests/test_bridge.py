import contextlib
import http.client
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import unittest
from unittest.mock import patch, Mock
import wave
import zipfile

import iniciar

ROOT = Path(__file__).resolve().parents[1]


class BridgeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.api = iniciar.serve()
        cls.thread = threading.Thread(target=cls.api.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.api.shutdown()
        cls.api.server_close()
        cls.thread.join()

    def hit(self, path, payload=None, overrides=None):
        conn = http.client.HTTPConnection(self.api.address, timeout=5)
        try:
            headers = {"X-Mandacarix": "1", "Origin": "http://"+self.api.address}
            headers.update(overrides or {})
            body = json.dumps(payload) if payload is not None else None
            conn.request("GET" if body is None else "POST", path, body=body, headers=headers)
            res = conn.getresponse()
            return res.status, res.read()
        finally:
            conn.close()

    def test_public_assets(self):
        for path in iniciar.PUBLIC:
            status, data = self.hit("/"+path)
            self.assertEqual(status, 200)
            self.assertEqual(data, (ROOT/path).read_bytes())
        self.assertEqual(self.hit("/")[1], (ROOT/"Abrir.html").read_bytes())
        self.assertEqual(self.hit("/iniciar.py")[0], 404)
        self.assertEqual(self.hit("/../model/train.tsv")[0], 404)
        self.assertEqual(self.hit("/web/../kernel/kernel.c")[0], 404)

    def test_loopback_and_origin(self):
        self.assertEqual(json.loads(self.hit("/status", {})[1]), {"whisper":False,"qemu":False})
        for header in [{"Origin":"https://example.org"},{"Host":"example.org"},{"X-Mandacarix":""}]:
            self.assertEqual(self.hit("/status", {}, header)[0],403)
        self.assertEqual(self.hit("/serial", {})[0],404)
        self.assertEqual(self.hit("/ask", ["test"])[0],400)
        self.assertEqual(self.hit("/status", {"x":"a"*65000})[0],413)

    @unittest.skipUnless((ROOT/"build/mx").exists(), "make native is required")
    def test_serial_contract(self):
        with contextlib.closing(iniciar.SerialVM([str(ROOT/"build/mx")])) as s:
            self.assertIn("Media: 24,00",s.request("demo"))
            self.assertIn("@J\t1\tconcluida", s.request(""))
            self.assertRaises(ValueError,s.request,"demo\nps")
            self.assertRaises(ValueError,s.request,"a"*1181)

    @patch.object(iniciar, "ollama")
    def test_local_agent_reads_ram_with_a_bound_loop(self, api):
        api.side_effect = [
            {"models":[{"name":"cpu"},{"name":"remote","remote_host":"test"},{"name":"x:cloud"}]},
            {"message":{"role":"assistant","content":"","tool_calls":[
                {"function":{"name":"ler_arquivo","arguments":{"caminho":"/tmp/a"}}}]}},
            {"message":{"role":"assistant","content":"Arquivo lido."}}]
        answer = iniciar.agent({"goal":"leia a","model":"cpu","files":{"/tmp/a":"teste"}})
        self.assertEqual(answer,{"answer":"Arquivo lido.","tools":["ler_arquivo"]})
        messages = api.call_args.args[1]["messages"]
        self.assertEqual(json.loads(messages[-1]["content"]),"teste")
        self.assertEqual(api.call_count,3)

    @patch.object(iniciar,"ollama")
    def test_agent_budget(self, api):
        api.side_effect = [{"models":[{"name":"cpu"}]}] + [
            {"message":{"role":"assistant","tool_calls":[{"function":{"name":"listar_arquivos","arguments":{}}}]}}]*4
        with self.assertRaisesRegex(ValueError,"quatro"):
            iniciar.agent({"goal":"x","model":"cpu"})
        self.assertEqual(api.call_count,5)

    def test_tools_are_limited(self):
        self.assertEqual(iniciar.tool_call("ler_arquivo",{"caminho":"/etc/passwd"},{}),"Arquivo ausente")
        self.assertEqual(iniciar.tool_call("estatistica",{"valores":[6,3,9]}, {})["media"],6)
        for name,args in [("shell",{}),("rm",{}),("estatistica",{"valores":[True]}),
                          ("estatistica",{"valores":[1]*101}),("ler_arquivo",{"caminho":"p","extra":1})]:
            self.assertRaises(ValueError,iniciar.tool_call,name,args,{})

    @patch.object(iniciar, "ollama")
    def test_cloud_aliases_excluded(self, api):
        api.return_value={"models":[{"name":"local"},{"name":"x:cloud"},{"name":"x","remote_model":"foo"}]}
        self.assertEqual(iniciar.models(),["local"])
        with self.assertRaises(ValueError):
            iniciar.agent({"model":"x:cloud","goal":"oi"})

    def test_no_whisper_or_invalid_wav(self):
        self.assertRaises(ValueError,iniciar.transcribe,None,b"")
        b=io.BytesIO()
        with wave.open(b,"wb") as w:
            w.setparams((2,2,44100,0,"NONE","not compressed"))
            w.writeframes(b"\0"*40000)
        self.assertRaises(ValueError,iniciar.transcribe,Mock(),b.getvalue())

    def test_wav_accepted_without_network_or_real_model(self):
        b=io.BytesIO()
        with wave.open(b,"wb") as w:
            w.setparams((1,2,16000,0,"NONE","not compressed"))
            w.writeframes(b"\0"*16000)
        model=Mock()
        model.transcribe.return_value=([Mock(text="mostrar tarefas",no_speech_prob=0.1)],None)
        fake_array=Mock()
        fake_array.astype.return_value=1
        numpy=Mock()
        numpy.frombuffer.return_value=fake_array
        with patch.dict(sys.modules,{"numpy":numpy}):
            result=iniciar.transcribe(model,b.getvalue())
        self.assertEqual(result["text"],"mostrar tarefas")
        self.assertEqual(model.transcribe.call_args.kwargs["language"],"pt")

    def test_exported_zip_and_python_project(self):
        code="""
        require('./web/image.js');require('./web/cpu.js');require('./web/agents.js');
        const c=new MX.Machine();c.send("projeto atlas");
        process.stdout.write(MX.zip(c.state.files));"""
        data=subprocess.check_output(["node","-e",code],cwd=ROOT)
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            self.assertIsNone(z.testzip())
            self.assertIn("home/dev/atlas/README.md",z.namelist())
            src=z.read("home/dev/atlas/main.py")
            compile(src,"main.py","exec")
            self.assertIn(b"Mandacarix",src)

    def test_start_scripts(self):
        for name in ("Mac.command","Linux.sh"):
            subprocess.run(["sh","-n",str(ROOT/name)],check=True)
            self.assertTrue(os.access(ROOT/name,os.X_OK))
        win=(ROOT/"Windows.cmd").read_bytes()
        self.assertIn(b"\r\n",win)
        self.assertIn(b"py -3 iniciar.py",win)
        self.assertIn(b'Abrir.html',win)


if __name__ == "__main__":
    unittest.main()
