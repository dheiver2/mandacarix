# Validação da versão 0.1.0

Preparação em Linux x86-64. A suíte de 32 testes compreende 13 testes em Python e 19 em JavaScript. Execute **make test** para reproduzir.

| Componente | Cobertura |
| --- | --- |
| ISO | Identificação de mídia inicializável, assinatura e soma do catálogo, igualdade da área carregada e da versão distribuída para o navegador |
| Núcleo | Inicialização no interpretador incluído, memória VGA, teclado PS/2 emulado e comparação de sessão com o código C nativo |
| Agentes | Roteamento, abstenção, prioridades, limites, cancelamento, cálculo, monitoração e reparo sem substituir código existente |
| Volume | Caminhos protegidos, capacidade, exportação ZIP, leitura e compilação sintática do main.py exportado |
| Ponte | Serviço HTTP em loopback, rotas permitidas, origem, limites das ferramentas, leitura de RAM e console serial em processo de teste |
| Interface | Eventos de controle e atualização de estado em objetos de teste, sem renderização gráfica |
| Voz | Reconhecimento e síntese simulados, desligamento do microfone, processamento de eventos finais, WAV mono e transcrição com modelo substituto |
| Inicializadores | Sintaxe dos scripts de shell, inspeção do arquivo Windows e preparação de voz com instalação simulada |

Não houve acesso a microfone físico, modelos reais de fala ou linguagem, QEMU instalado, hardware de boot, desktop Windows ou desktop macOS. O navegador de teste não alcançou o servidor isolado. A imagem não passou por validação independente em outro hipervisor. A execução em cada ambiente precisa ser confirmada no dispositivo de destino.

## Teste rápido no dispositivo

1. Abra o painel. Confirme que aparece “Núcleo ativo” e que o comando **uname -a** retorna Mandacarix.
2. Autorize o microfone. Diga “crie o projeto Atlas e depois leia o arquivo principal”. Confira a resposta falada e a presença de main.py e README.md.
3. Diga “monitore o projeto Atlas”. Remova apenas um arquivo de teste e confirme. Verifique se a auditoria informa a ausência.
4. Diga “repare o projeto Atlas” e depois “exportar arquivos”. Confira a pasta home/dev/atlas no ZIP.
5. Diga “parar de ouvir”. Confirme que a indicação de captura do navegador desaparece.
