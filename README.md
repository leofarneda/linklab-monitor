# linklab-monitor

Coleta diária dos desafios abertos da LinkLab (ACATE) para triagem da Veero.

- `.github/workflows/coleta.yml` roda todo dia às 07:17 (Brasília) e executa `scrape.mjs` (Playwright).
- `data/desafios.json`: desafios abertos hoje.
- `data/novos.json`: o que entrou/saiu na última mudança (campo `data`).
- `data/historico/`: uma foto por dia.

A avaliação de aderência à Veero é feita por uma tarefa agendada do Claude, que lê esses arquivos e envia a notificação.
Para rodar manualmente: aba **Actions → Coleta LinkLab → Run workflow**.
