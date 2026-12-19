# Arquitetura do Mandacarix 0.1.0

## Inicialização e isolamento

O carregador BIOS lê a área de inicialização da imagem ISO 9660, em modo El Torito sem emulação de disco, no endereço físico 0x7C00. O código em **kernel/boot.S** seleciona vídeo texto, instala a GDT, entra no modo protegido de 32 bits, prepara a pilha, limpa a seção BSS e chama **kmain**. O linker impõe limites à imagem e à área de dados. O núcleo usa endereços abaixo de 1 MiB.

O pacote tem três ambientes de execução do mesmo núcleo.

| Ambiente | O que executa | Entrada e saída |
| --- | --- | --- |
| Abrir.html | Interpretador i386 em JavaScript e área de carga copiada da ISO | Terminal web, comandos por voz, exportação |
| ISO em máquina virtual | Inicialização do convidado x86 em BIOS legado | Teclado PS/2, texto VGA e serial COM1 |
| Compilação HOST | Código C compilado como processo de teste | stdin e stdout |

A CPU implementada em **web/cpu.js** executa o subconjunto de instruções usado pelo binário incluído. Começa com o contrato de carga do BIOS, emula a escolha do modo VGA e verifica o salto para o modo protegido. Interrompe extensões desconhecidas. Não carrega imagens de terceiros. Uma recompilação com outro GCC pode emitir instruções adicionais e exigir adaptação do interpretador.

A interface lê o mesmo estado do núcleo pelo console serial. Ao receber o byte de controle 30 entre linhas, o núcleo responde com um cabeçalho **@S**, registros **@J** e **@F** e um terminador **@E**. O cabeçalho contém ciclos, pausa, ponte de modelo, tamanho do vocabulário, pasta corrente e projeto monitorado. Cada tarefa informa PID, estado, prioridade, agente, número de termos reconhecidos, margem, objetivo e resultado. Campos usam tabulações. O conteúdo de arquivos escapa barras invertidas e quebras de linha.

## Coordenação dos agentes

1. O controlador recebe uma frase ou um comando. Divide planos curtos e resolve referências como “arquivo principal” a partir do histórico. O shell trata a navegação e a administração diretamente.
2. O escalonador reserva um PID. Se a fila estiver ativa, alterna entre tarefas de mesma prioridade. A prioridade urgente precede a normal. A execução é cooperativa, com uma transição por ciclo.
3. O roteador local classifica um objetivo ou aceita uma escolha explícita. Os agentes internos consultam a memória ou geram uma orientação. A tarefa que precisa de um modelo fica aguardando a ponte.
4. A validação confere a presença de saída e as condições específicas da ferramenta. O agente de desenvolvimento confere os arquivos esperados. A validação não garante exatidão factual da resposta de um modelo.
5. Se o monitor estiver ligado, uma mudança pelo shell dentro do projeto observado agenda uma auditoria. O reparo exige um pedido separado e cria somente os itens ausentes.

Os estados possíveis são fila, planejada, validando, aguardando, concluída, cancelada e falhou. A CPU do navegador cede o controle ao detectar espera por entrada. No hardware emulado, o console faz polling e pode consumir um núcleo virtual ocioso. O núcleo não oferece preempção, separação de usuários ou proteção de memória entre agentes.

## Inferência na CPU

O arquivo **model/train.tsv** contém 64 exemplos sintéticos de quatro classes. **model/train.py** estima um classificador Naive Bayes multinomial com prior uniforme, suavização 0,35, centralização das log-verossimilhanças por termo e quantização em inteiros de oito bits. O cabeçalho gerado entra na compilação. Uma margem menor que 16 ou ausência de vocabulário reconhecido encaminha para revisão ou para a ponte de IA, quando habilitada. A margem é uma diferença entre escores, sem interpretação probabilística calibrada.

Os especialistas de rede, vendas e financeiro retornam roteiros de triagem. O agente de dados percorre uma lista de inteiros e devolve medidas descritivas. O agente dev reconcilia pastas e arquivos de um projeto Python com uma estrutura inicial. O agente sistema lê contadores reais da máquina. O agente de revisão sinaliza insuficiência de contexto. O agente IA usa um modelo externo ao núcleo, configurado no computador local. A versão não contém um LLM pré-treinado nem pesos de voz.

## Limites e permissões

| Recurso | Limite |
| --- | --- |
| Tarefas | 24 posições, incluindo finalizadas. Use “limpar histórico” para recuperar as posições |
| Volume em RAM | 24 entradas entre arquivos e diretórios criados. Uma já contém a mensagem de boas-vindas |
| Diretórios graváveis | /home/dev e /tmp |
| Arquivos e objetivos | Até 240 caracteres ASCII por arquivo ou objetivo |
| Caminho | Até 63 caracteres por caminho. Projetos com nomes de até 32 caracteres |
| Modelo | Até quatro rodadas, seis ferramentas no total, uma consulta simultânea na ponte |
| Controle por voz | Até seis instruções por plano e confirmação em 30 segundos |
| Ponte | Servidor HTTP somente em 127.0.0.1, origem conferida nas operações POST e lista fechada de arquivos servidos |

O serviço local é destinado a uma pessoa em uma máquina de confiança. Não o exponha por proxy nem use a ponte como serviço compartilhado. A verificação da origem do navegador não autentica outros processos locais. O modo QEMU usa uma única máquina por servidor e deve ficar em uma aba por vez. Interromper uma consulta descarta a resposta no painel, mas o servidor de modelo pode continuar calculando até o fim ou até o limite de tempo.

O histórico e os arquivos virtuais ficam em memória. Exportar gera uma cópia ZIP dos arquivos, sem checkpoints de execução. A limpeza de tarefas não apaga o texto que já apareceu na tela. Use “limpar tela” para removê-lo da exibição. A janela do navegador e o sistema operacional têm seus próprios comportamentos de privacidade.

## Compilar e verificar

Referência usada para a compilação do pacote em Linux x86-64, com GCC 14, GNU Make 4.3 ou superior, binutils, Python 3.12 e Node.js 24. O alvo x86 usa GCC com a opção -m32, sem libc de 32 bits. A compilação de teste HOST usa libc normal.

~~~sh
make clean
make -j2
make test
~~~

Os comandos geram **dist/mandacarix.iso**, **web/image.js** e uma versão de teste em **build/mx**. O teste compara o conteúdo da área BIOS da ISO com o binário do navegador e executa uma sessão idêntica no emulador e no processo nativo. A suíte usa a biblioteca padrão do Python e o executor de testes do Node.js.

Para iniciar a ISO separadamente em uma VM, selecione BIOS legado x86. O QEMU pode usar tradução de CPU em computadores ARM. A imagem não inclui UEFI, instalador de disco, driver de áudio ou pilha de rede. Use um ambiente virtual para experimentar.

~~~sh
qemu-system-x86_64 -accel tcg -m 32 -boot d -cdrom dist/mandacarix.iso -nic none -serial stdio -no-reboot
~~~

Para integrar a ISO à voz e ao painel, instale QEMU no PATH e use uma das opções seguintes.

~~~sh
python3 iniciar.py --qemu
python3 voz_local.py --qemu
~~~

A segunda opção exige preparação prévia do Whisper. Em Windows, substitua python3 por py -3. Para um teste independente de boot, execute **make test-qemu** em uma máquina com QEMU. Para usar só o console nativo de testes em Linux, execute **make native** e depois **./build/mx**.

## Referências técnicas

- [Especificação El Torito de mídia inicializável](https://www.quaxio.com/files/2018/bootable_cd_retro_game_tweet/el_torito.pdf)
- [Opções de execução do QEMU](https://www.qemu.org/docs/master/system/invocation.html)
- [Reconhecimento de fala do navegador e processamento no dispositivo](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)
- [Ferramentas na API do Ollama](https://docs.ollama.com/capabilities/tool-calling)
- [faster-whisper](https://github.com/SYSTRAN/faster-whisper) e [revisão do modelo multilíngue](https://huggingface.co/Systran/faster-whisper-base/tree/ebe41f70d5b6dfa9166e2c581c45c9c0cfc57b66)
