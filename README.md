# Scopa

App iPhone (Expo / React Native) per giocare a scopa 1v1: contro il computer oppure con un amico, con chat, rivincite e storico. Senza pubblicità.

## Avvio

Serve Node 22 o superiore (`.node-version`; con fnm: `fnm use`).

```bash
npm install
npx expo start      # poi inquadra il QR con la fotocamera dell'iPhone (serve l'app Expo Go)
npm test            # test del motore, delle animazioni e del server
npm run typecheck
npx expo lint
```

## Accesso con password

Chi apre l'app vede prima una schermata di login con la sola password (salvata poi sul dispositivo, si inserisce una volta sola). Chi arriva dal **link d'invito** non la vede: scrive il nome e preme **Entra**, senza poter creare partite né vedere lo storico.

- La password è verificata dal **server** (`POST /api/login`) e sta solo nel codice del server (`server/password.ts`), non in quello che arriva al browser. Anche la creazione di una partita viene rifiutata dal server senza password valida.
- Per cambiarla senza toccare il codice: su Render, nel servizio → **Environment** → aggiungi `SCOPA_PASSWORD` con il nuovo valore e salva (il servizio si riavvia). Chi aveva la vecchia password salvata dovrà inserire la nuova.
- Dopo 10 tentativi sbagliati dallo stesso indirizzo il login si blocca per 1 minuto.

## Server online su Render (link fisso, Mac spento)

Il file [render.yaml](render.yaml) descrive il servizio: un unico server gratuito che fa da arbitro delle partite e serve la versione web dell'app.

Prima volta:
1. Su [render.com](https://render.com) crea un account (puoi entrare con GitHub).
2. **New → Blueprint**, scegli il repository `scopa-test` e conferma. Render installa, costruisce e avvia in qualche minuto.
3. Il link sarà tipo `https://scopa-xxxx.onrender.com`. Aprilo con Safari e fai **Condividi → Aggiungi a schermata Home**: si apre a schermo intero come un'app.

Aggiornare: ogni `git push` su `main` ripubblica il sito da solo.

Tenerlo sempre sveglio (gratis): su [uptimerobot.com](https://uptimerobot.com) crea un account, poi **Add New Monitor** → tipo **HTTP(s)**, URL `https://<nome>.onrender.com/healthz`, intervallo **5 minuti**. Le 750 ore gratuite al mese di Render bastano per tenerlo acceso giorno e notte.

Limiti del piano gratuito:
- senza il ping di UptimeRobot, dopo 15 minuti senza giocatori il server si addormenta e la prima apertura richiede circa 1 minuto (l'app mostra "Sto svegliando il server…" con i secondi);
- lo storico si azzera quando il server si riavvia o si addormenta;
- se Render riavvia il server durante una partita (capita di rado), quella partita si perde.

## Giocare con un amico (server sul Mac)

Non serve l'App Store: il Mac fa da server. **L'amico gioca da Safari**, senza installare niente e senza account. Tu puoi usare Expo Go oppure lo stesso link.

Da fare una volta sola sul Mac: `brew install cloudflared`

Ogni volta che volete giocare:

```bash
fnm use
npm run party            # l'amico può essere ovunque (tunnel internet)
npm run party -- --lan   # oppure: siete sulla stessa rete Wi-Fi
```

1. Lo script prepara la versione web (circa 30 secondi) e stampa il **link per l'amico** (`https://….trycloudflare.com`).
2. Tu apri l'app: inquadra il QR con la Fotocamera (Expo Go, con lo stesso account Expo del Mac: `npx expo whoami`) oppure apri anche tu il link in Safari.
3. **Gioca online**: scegli il nome, poi **Crea partita (serie da 10)**, poi **Invita un amico**. Gli arriva un link che apre la partita con il codice già inserito: scrive il nome e tocca **Entra**.
4. Il Mac deve restare acceso finché giocate (lo script lo tiene sveglio). **Ctrl+C** chiude tutto.

Perché l'amico non usa Expo Go: quando apre un progetto da un tunnel internet, Expo Go vuole che il telefono abbia lo stesso account Expo del Mac. La versione web non ha questo vincolo.

Il link cambia a ogni avvio. Lo storico delle partite resta salvato sul Mac in `server/data/history.json`.
Opzioni: `--skip-web` riusa la versione web già generata (parte prima), `--dev` ricarica Expo mentre modifichi il codice.

Altri comandi:
- `npm run server`: solo il server di gioco (porta 8787; serve anche `dist-web` se esiste)
- `npm run server:smoke`: con il server avviato, due client finti giocano una partita intera

## Sticker della chat e avatar

Gli sticker stanno in `server/stickers/` (`.webp`, `.png` o `.gif`; nomi in minuscolo con cifre e trattini, es. `sticker-20.webp`). **Non fanno parte del sito pubblico**: il server li manda (`/api/sticker/<id>`) solo a chi ha un lasciapassare firmato, valido fino a 24 ore, che ricevono:
- chi fa il login con la password;
- chi è in una partita in cui uno dei due giocatori si chiama "Davide" (così anche chi entra dal link d'invito li vede).

Per aggiungerne:

```bash
cp ~/Desktop/nuovi-sticker/*.webp server/stickers/
npm run stickers     # rigenera l'elenco degli id in src/constants/stickers.ts
git add -A && git commit -m "Nuovi sticker" && git push
```

Gli **avatar** accanto ai nomi sono sticker scelti per nome (`avatarFor` in `server/protocol.ts`: Davide → `sticker-15`, Giorgia → `sticker-12`) e seguono le stesse regole. Chi gioca contro Davide prende l'avatar di Giorgia con qualunque nome ("Gio", "gio"…), tranne il computer.

## Struttura

- `src/app/`: schermate (Expo Router). `game/local` è la partita contro il computer, `online/*` quella con un amico.
- `src/components/`: tavolo animato (`board.tsx`), carte, riepilogo della smazzata, chat
- `src/game/`: le "scene" che trasformano le mosse in animazioni
- `src/online/`: client WebSocket e identità del giocatore
- `server/`: server di gioco (WebSocket). Stanze, chat, rivincite e storico. Le mosse le valida il server.
- `supabase/functions/_shared/scopa/`: **motore di gioco** in TypeScript puro (regole, punteggio, bot). Lo usano l'app (import `@scopa`), il server locale e, in futuro, un backend Supabase.
- `assets/cards/`: carte napoletane, di pubblico dominio (vedi `CREDITS.txt`)

## Regole implementate

- Mazzo napoletano da 40 carte. Si danno 3 carte a testa e 4 in tavola; inizia chi non ha distribuito.
- Se in tavola c'è una carta dello stesso valore, si è obbligati a prendere quella. Altrimenti si prende per somma. Se ci sono più prese possibili (es. un 9 con 7+2 o 5+4) compare un riquadro per scegliere; in alternativa si possono toccare prima le carte del tavolo da prendere.
- Quando qualcuno prende il 7 di denari compare "SETTEBELLO!" (insieme a "SCOPA!" se è anche scopa), con scintille dorate attorno alla carta. Con una scopa, una 🧹 spazza il tavolo (`src/components/table-effects.tsx`).
- Scopa quando si svuota il tavolo, tranne con l'ultima giocata della smazzata.
- A fine smazzata le carte rimaste in tavola vanno all'ultimo che ha preso.
- Punti: carte, denari, settebello, primiera (7=21, 6=18, A=16, 5=15, 4=14, 3=13, 2=12, figure=10) e scope. In caso di parità il punto non va a nessuno.
- Si gioca una **serie da 10 partite**. Una partita è una smazzata: si giocano tutte le 40 carte e la vince chi fa più punti.
- Una partita finita in **pareggio non conta**: compare "Partita finita in pareggio, non viene contata!" e la serie va avanti finché non ci sono 10 partite decise.
- La serie si **chiude in anticipo** quando chi è indietro non può più nemmeno pareggiare (es. 6–0: anche vincendo le 4 rimaste si arriverebbe a 6–4).
- In chat, quando l'avversario sta scrivendo compare "sta scrivendo…" accanto al suo nome e nella riga in basso.
- Tenendo premuto un messaggio della chat si può reagire con ❤️ 😂 😮 😢 👍 🔥 (una reazione a testa; toccare di nuovo la stessa la toglie). Sui propri messaggi di testo compare anche **Modifica**: il testo cambia per tutti e due, con la scritta "modificato".
- A fine partita c'è il riepilogo: la successiva parte quando **entrambi** premono **Continua**. Vince la serie chi ha vinto più partite.
- Online si gioca una **sfida al meglio delle 3 serie**: vince chi ne vince 2 (le serie in pareggio non contano). Dopo una sfida decisa, **Nuova sfida** riparte da 0–0.
- Nelle partite online con Davide c'è il tasto **cuore**: un cuore 3D vola dall'avatar di chi lo manda a quello dell'altro girando su se stesso, esplode e fa uscire "TI AMO ❤️" (circa 5 secondi, al massimo uno ogni 3 secondi a testa). Il cuore è disegnato da `scripts/render-heart.py` (Python con numpy e Pillow) in `assets/love/heart-3d.webp`.
- Chi crea la partita online sceglie il **tema del tavolo**: **Classico** (verde) o **Natale 🎄** (panno rosso con Babbo Natale e renne, neve sui bordi e una nevicata continua dietro le carte: sul web è disegnata su una sola tela, per non rallentare le animazioni). Con il tema di Natale, quando si fa scopa passa la **slitta di Babbo Natale** con le renne, si prende le carte e vola via (circa 3,6 secondi). I disegni si rigenerano con `python3 scripts/xmas-felt.py` e `python3 scripts/render-sleigh.py`.
- Il tasto con l'orologio in alto apre la **cronologia**: il conto della sfida, le serie già finite e le partite della serie in corso con i punti. I pareggi si vedono, con "non conta". Contro il computer c'è solo la serie in corso.
- Se una partita la vince il giocatore "Davide" compare uno di 3 messaggi d'amore; se la perde, uno di altri 5. Il messaggio è scelto a caso ma è uguale sui due schermi; con un pareggio o senza nessun "Davide" non compare niente (vedi `src/game/love.ts`).
