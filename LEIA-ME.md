# Mandacarix em cinco minutos

## 1. Abra a pasta descompactada

O arquivo **Abrir.html** funciona com os recursos da pasta **web**. Extraia o ZIP inteiro e mantenha a estrutura de diretórios. Não é necessário formatar o computador, alterar o boot ou instalar a ISO.

| Plataforma | Pelo gerenciador de arquivos | Pelo terminal, dentro da pasta |
| --- | --- | --- |
| Windows | Abra Windows.cmd | py -3 iniciar.py |
| macOS | Abra Mac.command | python3 iniciar.py |
| Linux | Abra Linux.sh ou use a opção de executar | sh Linux.sh |

Para o modo com servidor, use Python 3.10 ou superior. O servidor escolhe uma porta livre em 127.0.0.1 e abre o navegador padrão. Deixe a janela do terminal aberta durante o uso. Encerre com Ctrl+C. Se o navegador não abrir, copie o endereço exibido pelo inicializador. Se o sistema restringir a execução de scripts, use o arquivo HTML ou o comando Python diretamente.

## 2. Escolha como falar

1. No painel **Controle por voz**, escolha o reconhecimento desejado. O **microfone começa desligado**.
2. Clique em **Ativar microfone** ou pressione F2. Autorize o acesso ao microfone na janela do navegador.
3. Fale quando aparecer **Ouvindo em português** ou **Ouvindo com Whisper**. Aguarde a resposta antes de falar de novo.
4. Diga **“Parar de ouvir”** para encerrar. F2 também desliga a escuta. Esc cancela uma confirmação pendente ou desliga o microfone.

| Motor de entrada | Como funciona |
| --- | --- |
| Fala do navegador | Usa o reconhecimento oferecido pelo navegador, que pode transmitir áudio ao seu provedor. Escolha esse modo somente se concordar. |
| Fala local do navegador | Exige suporte ao reconhecimento no dispositivo e o pacote de idioma pt-BR. Se faltar suporte, o sistema interrompe a escuta. |
| Whisper local | Transcreve na CPU do computador pelo servidor local. Prepare o modelo conforme a seção 4. |

A resposta falada usa uma voz **local** em português do sistema. Se não houver voz local disponível, o texto continuará no terminal. Instale uma voz pt-BR nas opções de fala ou acessibilidade do sistema e reabra o navegador. A escuta é suspensa durante a leitura, volta depois da resposta e pode parar após inatividade.

O reconhecimento de voz exige suporte e permissão do navegador. Caso a abertura direta do HTML restrinja o áudio, use o inicializador com Python. As mesmas frases podem ser digitadas. O indicador de ondas mostra o estado do microfone e da leitura. Ele não mede o volume de áudio.

## 3. Converse com o sistema

| Diga | Resultado ou comando equivalente |
| --- | --- |
| “Mandacarix, crie o projeto Atlas e depois leia o arquivo principal” | Cria a pasta em /home/dev e lê main.py |
| “Monitore o projeto Atlas” | watch atlas |
| “Verifique o projeto Atlas” | audit atlas |
| “Repare o projeto Atlas” | repair atlas |
| “Parar monitoramento” | unwatch |
| “Liste os arquivos” | ls |
| “Entrar na pasta Atlas” | cd atlas |
| “Onde estou?” | pwd |
| “Escreva olá mundo no arquivo nota ponto txt” | echo ola mundo > nota.txt |
| “Leia o arquivo nota ponto txt” | cat nota.txt |
| “Buscar mundo no arquivo nota ponto txt” | grep mundo nota.txt |
| “Contar palavras do arquivo nota ponto txt” | wc nota.txt |
| “Voltar uma pasta” | cd .. |
| “Calcule a média de dez, vinte e trinta” | Aciona o agente de dados |
| “Salve o resultado no arquivo resumo ponto txt” | Guarda o último resultado curto em RAM |
| “Pausar fila” | pause |
| “Urgente, perda de sinal na fibra” | Adiciona uma tarefa prioritária |
| “Próximo passo” | step |
| “Mostrar processos” | ps |
| “Ver tarefa dois” | show 2 |
| “Cancelar tarefa dois” | kill 2, com confirmação |
| “Retomar fila” | resume |
| “Mostrar memória” | free |
| “Versão do sistema” | uname -a |
| “Abrir agentes”, “abrir arquivos”, “abrir tarefas” ou “abrir terminal” | Navega pelo painel |
| “Repita”, “silêncio” ou “ativar leitura” | Controla a saída falada |
| “Exportar arquivos” | Solicita ao navegador o download de mandacarix-arquivos.zip |
| “Apagar arquivo nota ponto txt” | rm nota.txt, com confirmação |
| “Reiniciar sistema” | Reinicia a CPU do navegador após confirmação |
| “Abrir ajuda” | Exibe outros exemplos |

Para confirmar uma operação, diga **“confirmar”** em uma nova fala, em até 30 segundos. Diga **“cancelar”** para desistir. A interface pede confirmação para exclusões, nova gravação em arquivos existentes, cancelamento de tarefa, limpeza do histórico e reinicialização. O console serial direto da ISO recebe os comandos literalmente.

O planejador entende até seis etapas ligadas por “e depois”. Se uma delas falhar, exigir confirmação ou ficar à espera de outro serviço, execute as dependentes depois de resolver a pendência. Ao ditar textos, faça um pedido de gravação por vez. A entrada do núcleo é ASCII e a interface normaliza os acentos. Para preservar maiúsculas em código, use comandos digitados.

### Exercício de recuperação

Crie o projeto Atlas e ative o monitor. Na tela de arquivos, remova o README de exemplo e confirme. A tarefa de auditoria identifica a ausência. Diga **“Repare o projeto Atlas”**. O agente recria os modelos ausentes e preserva os arquivos presentes. A reparação repõe o modelo inicial, sem recuperar texto apagado. O monitor acompanha um projeto por vez e consome uma posição na fila por auditoria.

### Exercício de dados

~~~sh
echo 12 15 18 20 > latencias.txt
cat latencias.txt | agent dados
~~~

A soma é 65 e a média é 16,25. O agente aceita inteiros de 0 a 999999 separados por espaços. Números negativos e frações ficam fora desse modo. Para analisar uma lista de arquivo por voz, diga “Analise o arquivo latencias ponto txt”.

## 4. Reconhecimento local com Whisper

A preparação é opcional e requer internet uma vez, Python com venv e acesso ao PyPI e ao Hugging Face. Ela cria um ambiente isolado na pasta **.voz**, instala o faster-whisper e baixa a revisão indicada no código do modelo multilíngue Base. Reserve espaço para o modelo e as dependências. O microfone permanece desligado até a ativação.

| Plataforma | Primeira execução | Próximas execuções |
| --- | --- | --- |
| Windows | py -3 voz_local.py --preparar | py -3 voz_local.py |
| macOS e Linux | python3 voz_local.py --preparar | python3 voz_local.py |

O painel seleciona **Whisper local** quando recebe a indicação do servidor. O áudio é segmentado no navegador e enviado em WAV mono de 16 kHz ao endereço local. O servidor processa as amostras em memória. Use falas curtas com pausa no fim. A qualidade depende do microfone, do ruído e da pronúncia de nomes e caminhos.

Se já existir uma instalação do faster-whisper e um modelo convertido, use **python3 iniciar.py --whisper /caminho/do/modelo**. No Windows, substitua python3 por py -3 e informe o caminho local entre aspas.

## 5. Ative o modelo de linguagem, se desejar

1. Inicie o Ollama com um modelo local instalado que aceite ferramentas. O Mandacarix consulta exclusivamente 127.0.0.1 na porta 11434. Não baixa um LLM.
2. Abra o painel pelo inicializador Python e diga **“Listar modelos”**.
3. Diga **“Selecionar modelo um”** ou indique outro número da lista.
4. Experimente **“Pergunte à IA quais arquivos existem e explique o programa principal”**.
5. Diga **“Desativar modelo”** para voltar aos agentes internos.

Ao ativar a integração, tarefas gerais e pedidos explícitos à IA podem compartilhar com o modelo o objetivo e o conteúdo solicitado da RAM virtual. A ponte envia uma cópia dos arquivos virtuais ao seu processo Python local e atende ferramentas de listagem, leitura e estatística. Não entrega ao modelo um shell do computador. Confira se o seu próprio servidor de inferência usa pesos locais. Modelos identificados como remotos ou cloud são filtrados.

O modo básico funciona sem Whisper, Ollama, GPU ou chave de API. A preparação da voz local e a instalação de modelos são opcionais. Saiba mais na [documentação técnica](docs/ARQUITETURA.md).
