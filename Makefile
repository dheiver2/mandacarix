CC = gcc
PYTHON ?= python3
CFLAGS := -m32 -march=i386 -std=c11 -ffreestanding -fno-builtin -fno-pic -fno-pie \
          -fno-stack-protector -fno-asynchronous-unwind-tables -fno-unwind-tables \
          -mno-sse -mno-mmx -fno-jump-tables -fno-tree-switch-conversion -Os \
          -Wall -Wextra -Werror -Ibuild
.PHONY: all clean test qemu test-qemu
all: dist/mandacarix.iso web/image.js
build:
	mkdir -p build
build/model.h: model/train.py model/train.tsv | build
	$(PYTHON) model/train.py > $@.tmp && mv $@.tmp $@
build/boot.o: kernel/boot.S | build
	$(CC) -m32 -c $< -o $@
build/kernel.o: kernel/kernel.c kernel/console.h build/model.h
	$(CC) $(CFLAGS) -c $< -o $@
build/kernel.elf: build/boot.o build/kernel.o kernel/link.ld
	ld -m elf_i386 --build-id=none -T kernel/link.ld build/boot.o build/kernel.o -o $@
build/kernel.bin: build/kernel.elf
	objcopy -O binary $< $@
dist/mandacarix.iso web/image.js &: build/kernel.bin tools/image.py
	$(PYTHON) tools/image.py
test: all build/mx
	$(PYTHON) -m unittest discover -s tests -v
	node --test tests/*.test.js
qemu: all
	qemu-system-i386 -m 32 -cdrom dist/mandacarix.iso -boot d -serial stdio -no-reboot
test-qemu: all
	$(PYTHON) tests/qemu_smoke.py
clean:
	rm -rf build

build/mx: kernel/kernel.c kernel/console.h build/model.h
	$(CC) -DHOST -O2 -Ibuild -std=c11 -Wall -Wextra -Werror $< -o $@
native: build/mx
