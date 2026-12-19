OUTPUT_FORMAT(elf32-i386)
ENTRY(_start)
PHDRS {
  code PT_LOAD FLAGS(5);
  data PT_LOAD FLAGS(6);
}
SECTIONS {
  . = 0x7c00;
  .boot : { KEEP(*(.boot)) } :code
  .text : { *(.text*) } :code
  .rodata : { *(.rodata*) } :code
  . = ALIGN(16);
  .data : { *(.data*) } :data
  __file_end = .;
  .bss (NOLOAD) : {
      __bss_start = .;
      *(.bss*) *(COMMON)
      __bss_end = .;
  } :data
  ASSERT(__file_end <= 0x10000, "boot image crosses 64 KiB segment")
  ASSERT(__bss_end < 0x60000, "kernel overlaps stack")
  /DISCARD/ : { *(.comment*) *(.note*) *(.eh_frame*) }
}
