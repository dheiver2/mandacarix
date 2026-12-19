"""No downloads, audio capture or real model service in these tests."""
import subprocess
import sys
import unittest
from unittest.mock import patch
import voz_local


class VoiceInstallTests(unittest.TestCase):
    def test_no_install_on_plain_launch(self):
        res=subprocess.run([sys.executable,"voz_local.py","--help"],capture_output=True)
        self.assertEqual(res.returncode,0)
        self.assertIn(b"--preparar",res.stdout)

    @patch.object(voz_local.venv,"EnvBuilder")
    @patch.object(voz_local.subprocess,"run")
    def test_prepare_is_explicit_and_model_is_pinned(self,run,builder):
        voz_local.prepare()
        builder.return_value.create.assert_called_once_with(voz_local.ENV)
        self.assertEqual(run.call_count,2)
        call=run.call_args.args[0]
        self.assertIn("token=False",call[2])
        self.assertEqual(len(call[3]),40)
        self.assertEqual(call[-1],str(voz_local.MODEL))
