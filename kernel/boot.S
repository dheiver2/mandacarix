/* The El Torito no-emulation entry loads the complete image at 0000:7c00. */
.section .boot,"ax"
.code16
.global _start
_start:
    cli
    cld
    xorw %ax, %ax
    movw %ax, %ds
    movw %ax, %es
    movw %ax, %ss
    movw $0x7c00, %sp
    movw $0x0003, %ax
    int $0x10                    /* VGA text mode, 80 by 25 */
    cli
    xorw %ax, %ax
    movw %ax, %ds
    lgdt gdt_desc
    movl %cr0, %eax
    orl $1, %eax
    movl %eax, %cr0
    ljmpl $8, $protected

.balign 8
gdt:
    .quad 0
    .quad 0x00cf9a000000ffff       /* flat 32-bit code */
    .quad 0x00cf92000000ffff       /* flat 32-bit data */
gdt_desc:
    .word . - gdt - 1
    .long gdt

.code32
protected:
    movw $16, %ax
    movw %ax, %ds
    movw %ax, %es
    movw %ax, %fs
    movw %ax, %gs
    movw %ax, %ss
    movl $0x80000, %esp
    cld
    movl $__bss_start, %edi
    movl $__bss_end, %ecx
    subl %edi, %ecx
    xorl %eax, %eax
    rep stosb
    call kmain
halt:
    hlt
    jmp halt
.org 510
.word 0xaa55
.section .note.GNU-stack,"",@progbits
