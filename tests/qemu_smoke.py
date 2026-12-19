"""Optional independent BIOS smoke test with QEMU and no network."""
from pathlib import Path
import contextlib
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from iniciar import SerialVM, qemu_command

with contextlib.closing(SerialVM(qemu_command())) as vm:
    result=vm.request("demo")
    if "Media: 24,00" not in result or "@J\t2\tconcluida\t1\trede" not in result:
        raise SystemExit("Resultado inesperado no QEMU.")
    print("ISO iniciada. Agentes dados e rede verificados.")
