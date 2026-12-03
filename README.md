# Linhagem

Um laboratório interativo de seleção natural, inspirado no experimento AI-Worms de 2019.

**[Abra o experimento no GitHub Pages.](https://gmbueno.github.io/linhagem/)**

Mude o habitat, observe a busca por alimento e siga os genes de cada geração. A ficha individual mostra as diferenças entre um verme e seu progenitor. O histórico compara a população atual com a fundadora.

## Como funciona

- Cada rodada começa com 48 indivíduos. Ao longo de 12 segundos simulados, eles procuram alimento e gastam energia.
- Visão aumenta o alcance de busca. Velocidade ajuda a chegar primeiro. Manter percepção e movimento gasta energia. Economia reduz o gasto basal e limita o movimento.
- A reprodução reinicia a população com descendentes dos sobreviventes. Com seleção por energia ligada, maior energia ao fim da rodada aumenta a chance de ser sorteado por filhote. Com o controle desligado, todos os sobreviventes têm a mesma chance.
- Cada descendente herda três valores entre 0 e 100, com mutações sorteadas de forma independente dentro da faixa do controle. A simulação começa sempre com a mesma população fundadora. Mudar o habitat também altera a distribuição e a renovação do alimento.
- As médias são medidas no início de cada geração, antes que seus membros comecem a competir. O texto abaixo do gráfico compara os progenitores (ponderados pelo número de filhos) com a população inicial da rodada.

Os vermes e os genes são fictícios. A escolha de quem se reproduz é probabilística, e uma mudança isolada pode refletir tanto a seleção quanto o acaso.

## Rodar localmente

Sirva a pasta do projeto com `python3 -m http.server 8000` e abra [localhost:8000](http://localhost:8000). A simulação roda inteiramente no navegador. Não há instalação de dependências.

## Referências

- [HHMI BioInteractive — The Making of the Fittest](https://www.biointeractive.org/classroom-resources/making-fittest-natural-selection-and-adaptation)
- [NetLogo — Wolf Sheep Simple 3](https://ccl.northwestern.edu/netlogo/models/WolfSheepSimple3)

## Controles do jogo

- **Jogar / Pausar** ou **Espaço**. Escolha **1×, 2×, 4× ou 8×** para alterar o ritmo. **N** avança uma geração e pausa. **F** alterna a tela cheia quando o navegador permite.
- **Soltar alimento** libera uma reserva por geração. Escolha a posição na arena ou pressione **Enter** com a arena focada para colocar no centro.
- **Missão Da seca à chuva**. Primeiro, termine uma rodada inteira em Escassez com pelo menos 36 sobreviventes e eleve a Economia média da prole em 8 pontos em relação à geração 0. Depois, leve a mesma colônia para Abundância e mantenha 44 sobreviventes e 5,5 alimentos coletados por verme por duas rodadas seguidas. A seleção por energia precisa estar ligada durante as rodadas da missão.
- As quatro cores identificam famílias e são herdadas. Clique numa família para vê-la em destaque. As famílias começam com tendências diferentes, e a mutação pode alterar essas características ao longo da partida.
- O placar na arena mostra a porcentagem de indivíduos nascidos com cada gene em pelo menos 65 de 100, além da mudança em pontos percentuais em relação à geração anterior. Clique em um gene para destacar os vermes que têm valor alto na arena. O painel lateral mostra as médias dos genes.
- Em **Genes**, compare a colônia com a fundadora ou selecione um verme para ver as diferenças em relação ao progenitor.
