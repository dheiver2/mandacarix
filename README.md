# Mandacarix

**Sistema operacional experimental para agentes, com terminal inspirado no Unix e controle por voz em português.**

Versão 0.1.0 · Núcleo próprio em C e Assembly x86 · Interface local · Licença MIT

**Experimente no navegador:** [huggingface.co/spaces/DHEIVER/mandacarix](https://huggingface.co/spaces/DHEIVER/mandacarix)

Abra **Abrir.html** na pasta descompactada para executar o núcleo sem instalar nada. O emulador lê os mesmos bytes de inicialização da ISO. Os comandos e as tarefas rodam dentro do Mandacarix. O computador que o hospeda mantém seu sistema operacional.

| Sistema | Inicializador recomendado para voz e modelos locais |
| --- | --- |
| Windows | Windows.cmd |
| macOS, Intel ou Apple Silicon | Mac.command |
| Linux | Linux.sh |

Os inicializadores procuram Python 3.10 ou superior. Sem ele, tentam abrir a versão básica. Consulte [LEIA-ME.md](LEIA-ME.md) para testar a voz, configurar o Whisper e selecionar um modelo do Ollama.

## Telas

| Início | Terminal e agentes |
| --- | --- |
| ![Tela inicial com neofetch](docs/telas/01-inicio.png) | ![Projeto Atlas criado e agente de dados calculando a média](docs/telas/02-terminal-agentes.png) |
| **Tarefas** | **Arquivos** |
| ![Fila de tarefas do escalonador](docs/telas/03-processos.png) | ![Volume temporário em RAM](docs/telas/04-arquivos.png) |
| **Agentes** | **Ajuda** |
| ![Nove papéis de agente](docs/telas/05-agentes.png) | ![Comandos e ajuda](docs/telas/06-ajuda.png) |

## Primeira tarefa

Ative o microfone pelo botão ou pela tecla F2. Autorize o acesso e diga **“Crie o projeto Atlas e depois leia o arquivo principal”**. O agente de desenvolvimento verifica o espaço, cria a pasta e os arquivos em memória, confere o resultado e mostra o programa. Diga **“Exportar arquivos”** para guardar uma cópia em ZIP.

Para experimentar no terminal, digite uma linha por vez.

~~~sh
projeto atlas
watch atlas
ls /home/dev/atlas
cat atlas/main.py
echo 18 24 30 > tempos.txt
cat tempos.txt | agent dados
ps
~~~

O agente de dados calcula uma média de 24. A monitoração dispara uma auditoria quando um arquivo do projeto é criado, alterado ou removido no volume virtual.

## O que está incluído

- Escalonador de tarefas cooperativas, com prioridade, pausa, execução passo a passo e cancelamento.
- Roteamento de texto em português por um pequeno classificador estatístico executado na CPU.
- Nove papéis de agente, incluindo triagem, tratamento de dados, desenvolvimento, revisão e acesso opcional a um modelo local.
- Shell, diretórios em RAM, arquivos virtuais de sistema, console serial, vídeo VGA e entrada PS/2.
- Interface web sem CDN, reconhecimento de voz opcional, síntese de fala local e exportação dos arquivos.
- Imagem ISO 9660 para inicialização em BIOS x86, fontes, exemplos, treinamento, testes e instruções de recompilação.

## Escopo da versão

O núcleo implementa sua própria interface de comandos. Não há compatibilidade binária com Linux, Bash, pacotes de distribuição ou execução de programas de terceiros. O projeto Python gerado é um modelo inicial para exportar. A voz, o acesso ao Ollama e a exportação em ZIP dependem da interface do navegador. A ISO isolada funciona por teclado ou serial.

O sistema interpreta um conjunto delimitado de objetivos. Para pedidos abertos, conecte um modelo com suporte a ferramentas. Ações de rede, comerciais e financeiras produzem orientações de demonstração. Não há acesso a equipamentos, contas ou dados de clientes.

**Os dados ficam em RAM.** Exporte antes de fechar, atualizar ou reiniciar. Na opção QEMU o volume acompanha a vida da máquina virtual. Não use a versão experimental para armazenar segredos ou operar serviços críticos.

## Desenvolvimento

Leia [Arquitetura e testes](docs/ARQUITETURA.md). Em Linux com GCC, GNU Make, binutils, Python e Node.js, use **make test** para recompilar e executar a suíte. A versão pré-compilada acompanha o pacote.

O nome Mandacarix combina o mandacaru do Nordeste com uma referência à tradição Unix. O código autoral é distribuído sob a [licença MIT](LICENSE). Modelos e ferramentas externos seguem suas próprias licenças.
