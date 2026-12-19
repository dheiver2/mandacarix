#!/usr/bin/env python3
"""Optional preparation of Portuguese CPU recognition. No network on normal launch."""
import argparse
import os
from pathlib import Path
import subprocess
import sys
import venv

ROOT = Path(__file__).resolve().parent
CACHE = ROOT/".voz"
ENV = CACHE/"venv"
MODEL = CACHE/"base"
PYTHON = ENV/("Scripts/python.exe" if os.name == "nt" else "bin/python")
REVISION = "ebe41f70d5b6dfa9166e2c581c45c9c0cfc57b66"


def prepare():
    print("Criando o ambiente de voz em .voz e baixando as dependências e o modelo multilíngue.",flush=True)
    venv.EnvBuilder(with_pip=True).create(ENV)
    subprocess.run([str(PYTHON),"-m","pip","install","faster-whisper>=1.1,<2","huggingface-hub>=0.24,<2"],check=True)
    download = (
        "from huggingface_hub import snapshot_download\n"
        "import sys\n"
        "snapshot_download(repo_id='Systran/faster-whisper-base',revision=sys.argv[1],"
        "local_dir=sys.argv[2],token=False,"
        "allow_patterns=['config.json','model.bin','tokenizer.json','vocabulary.txt','README.md'])"
    )
    subprocess.run([str(PYTHON),"-c",download,REVISION,str(MODEL)],check=True)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--preparar",action="store_true",help="Instalar dependências e baixar o modelo uma vez.")
    p.add_argument("--qemu",action="store_true",help="Inicializar a ISO com QEMU.")
    p.add_argument("--no-open",action="store_true",help="Exibir o endereço sem abrir o navegador.")
    args=p.parse_args()
    if args.preparar:
        prepare()
    if not PYTHON.is_file() or not (MODEL/"model.bin").is_file():
        p.error("Execute voz_local.py --preparar uma vez com internet. Consulte LEIA-ME.md.")
    cmd=[str(PYTHON),str(ROOT/"iniciar.py"),"--whisper",str(MODEL)]
    if args.no_open:
        cmd.append("--no-open")
    if args.qemu:
        cmd.append("--qemu")
    try:
        return subprocess.call(cmd)
    except KeyboardInterrupt:
        return 130


if __name__=="__main__":
    sys.exit(main())
