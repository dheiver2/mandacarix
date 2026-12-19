/* Console back ends. In the guest the UART carries both the shell and snapshots. */
#ifdef HOST
#include <stdio.h>
static void console_init(void) { setvbuf(stdout, NULL, _IONBF, 0); }
static void color(unsigned char c) { (void)c; }
static void put(char c) { putchar(c); }
static int get(void) { return getchar(); }
static void clear(void) { fputs("\033[H\033[2J", stdout); }
static int wire;
#else
typedef unsigned char u8;
static inline u8 in(unsigned short port) {
    u8 x;
    __asm__ volatile ("inb %1, %0" : "=a"(x) : "Nd"(port));
    return x;
}
static inline void out(unsigned short port, u8 x) {
    __asm__ volatile ("outb %0, %1" :: "a"(x), "Nd"(port));
}
#define COM 0x3f8
static volatile unsigned short *const screen = (volatile unsigned short *)0xb8000;
static int at, wire;
static u8 ink = 7;
static void color(u8 c) { ink = c; }
static void clear(void) {
    for (int i = 0; i < 2000; i++) screen[i] = 0x0720;
    at = 0;
}
static void console_init(void) {
    out(COM+1, 0); out(COM+3, 0x80);
    out(COM, 1); out(COM+1, 0);     /* 115200 baud */
    out(COM+3, 3); out(COM+2, 0xc7); out(COM+4, 0x0b);
    out(0x3d4, 10); out(0x3d5, 0x20); /* software prompt */
    clear();
}
static void serial(char c) {
    for (int i = 0; i < 65535; i++) {
        if (in(COM+5) & 32) { out(COM, c); break; }
    }
}
static void put(char c) {
    if (c == '\n') serial('\r');
    serial(c);
    if (wire) return;
    if (c == '\n') at += 80 - at % 80;
    else if (c == '\b') { if (at) --at; }
    else screen[at++] = ((unsigned)ink << 8) | (u8)c;
    if (at >= 2000) {
        for (int i = 0; i < 1920; i++) screen[i] = screen[i+80];
        for (int i = 1920; i < 2000; i++) screen[i] = 0x0720;
        at = 1920;
    }
}
static int get(void) {
    static const char keys[] =
        "\0\0" "1234567890-=\b\tqwertyuiop[]\n\0asdfghjkl;'"
        "\x60" "\0\\zxcvbnm,./\0*\0 ";
    static const char shiftkeys[] =
        "\0\0!@#$%^&*()_+\b\tQWERTYUIOP{}\n\0ASDFGHJKL:\""
        "~\0|ZXCVBNM<>?\0*\0 ";
    static int shift;
    for (;;) {
        if (in(COM+5) & 1) return in(COM);
        if (in(0x64) & 1) {
            int s = in(0x60);
            if (s == 42 || s == 54) shift = 1;
            else if (s == 170 || s == 182) shift = 0;
            else if ((unsigned)s < sizeof(keys) && keys[s])
                return shift ? shiftkeys[s] : keys[s];
        }
        __asm__ volatile ("pause");
    }
}
#endif
