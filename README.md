# Prší online

Webová hra pro 2–4 hráče v reálném čase (počítač i mobil). Node.js + WebSocket, frontend bez buildu.

## Spuštění
```
npm install
npm start      # http://localhost:3000 (PORT lze změnit proměnnou prostředí)
npm test
```
Jeden hráč vytvoří hru a sdílí kód nebo odkaz; ostatní se připojí a hostitel hru spustí. Hráč se po výpadku spojení vrátí automaticky.

## Pravidla (zjednodušená)
- Mariášové karty (32), každý dostane 4 karty. Hraje se kartou stejné barvy nebo hodnoty.
- **Sedmička**: další hráč bere 2 karty, nebo zahraje sedmu (trestné karty se sčítají).
- **Eso**: další hráč stojí, nebo zahraje eso.
- **Svršek**: lze zahrát na cokoli (mimo aktivní sedmu/eso) a změnit barvu.
- Nelze-li hrát, líznu 1 kartu a tah končí. Vyhrává, kdo se zbaví všech karet.
