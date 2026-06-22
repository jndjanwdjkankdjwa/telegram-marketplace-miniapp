# Bottega — Telegram Mini App marketplace multi-venditore

Mini app Telegram che permette a piu' venditori di registrarsi, pubblicare
prodotti (nome, foto, descrizione, prezzo, contatto) e raccogliere
recensioni a stelle dai clienti. I clienti **non** devono registrarsi:
lasciano una recensione inserendo un **codice acquisto** che il venditore
genera e consegna solo dopo che la vendita e' stata completata. Questo
impedisce recensioni finte e garantisce che ogni recensione corrisponda a
un acquisto reale.

## Architettura

```
telegram-marketplace-miniapp/
├── backend/              Server Node.js + Express + SQLite
│   ├── server.js         Entry point, monta le routes e serve il frontend
│   ├── db.js             Schema SQLite (modulo nativo node:sqlite)
│   ├── middleware/auth.js   Verifica JWT dei venditori
│   ├── routes/
│   │   ├── auth.js       Registrazione e login venditori
│   │   ├── sellers.js    Profilo venditore, generazione codici acquisto
│   │   ├── products.js   CRUD prodotti + upload foto
│   │   └── reviews.js    Recensioni clienti (validazione codice)
│   └── uploads/          Foto prodotto caricate (statiche)
└── frontend/              Telegram Mini App (HTML/CSS/JS puro)
    ├── index.html
    ├── style.css
    └── app.js
```

Nessun framework frontend: e' una SPA con HTML/CSS/JS vanilla che usa il
[Telegram WebApp SDK](https://core.telegram.org/bots/webapps) per
integrarsi con il client Telegram (tema, dati utente, ecc).

Il database usa il modulo **nativo** `node:sqlite` di Node.js (incluso
dalla 22.5 in poi): non servono compilazioni native né dipendenze esterne
per il database. Richiede **Node.js >= 22.5**.

## Modello dati

- **sellers**: account venditore (username, password hash, nome bottega, contatto)
- **products**: prodotti pubblicati, ognuno legato a un venditore (`seller_id`)
- **purchase_codes**: codici generati dal venditore dopo un acquisto, consumabili una sola volta
- **reviews**: recensioni cliente (stelle 1-5 + commento), ognuna legata a un codice usato

Supporta nativamente **piu' venditori in contemporanea** e **piu' prodotti
per venditore**, perche' ogni tabella e' indicizzata per `seller_id` e i
permessi di modifica sui prodotti sono verificati lato server.

## Avvio in locale

```bash
cd backend
npm install
cp .env.example .env     # poi modifica JWT_SECRET e (se serve) PORT
npm start
```

Il server si avvia su `http://localhost:3000` e serve sia le API
(`/api/...`) sia il frontend statico (`/`), quindi basta aprire quell'URL
nel browser per testare l'app prima di collegarla a Telegram.

### Variabili d'ambiente (`backend/.env`)

| Variabile             | Descrizione                                                   |
|-----------------------|----------------------------------------------------------------|
| `PORT`                | Porta del server (default 3000)                                |
| `JWT_SECRET`           | Segreto per firmare i token di login venditore — **cambialo!** |
| `TELEGRAM_BOT_TOKEN`   | Token del bot (BotFather), utile se in futuro vuoi validare `initData` |
| `PUBLIC_BASE_URL`      | URL pubblico del backend, usato per costruire i link alle foto |

## Collegare l'app a Telegram (Mini App / WebApp)

1. Apri una chat con **@BotFather** su Telegram.
2. Crea un bot con `/newbot` (se non ne hai gia' uno).
3. Esegui `/newapp` (o `/mybots` → il tuo bot → Bot Settings → Menu Button /
   Mini Apps) e indica l'URL pubblico dove hai pubblicato il backend
   (es. `https://tuodominio.com`), che deve servire HTTPS.
4. Imposta il "Menu Button" del bot in modo che apra quell'URL: cosi'
   premendo il pulsante della tastiera del bot si apre la mini app.
5. Pubblica il backend su un hosting con HTTPS (Telegram richiede HTTPS
   per le Mini App). Va benissimo un qualsiasi VPS, Render, Railway, Fly.io
   ecc.: basta esporre la cartella `backend` con `npm start` e un
   reverse proxy/HTTPS davanti (es. Nginx + Let's Encrypt, oppure il
   certificato gestito dalla piattaforma scelta).
6. Aggiorna `PUBLIC_BASE_URL` nel `.env` con l'URL pubblico definitivo.

> Nota: l'app funziona anche come semplice sito web (browser normale),
> il Telegram WebApp SDK viene caricato ma degrada in modo silenzioso se
> non sei dentro Telegram (es. l'etichetta utente resta "Ospite").

## Flusso d'uso

**Venditore**
1. Tab "Vendi" → Registrati (nome bottega, username, password, contatto).
2. Dalla dashboard: "+ Aggiungi prodotto" → nome, descrizione, prezzo, contatto, foto.
3. Dopo aver concluso una vendita fuori dall'app (es. su chat Telegram),
   il venditore genera un codice da "Genera codice acquisto" (puo' essere
   legato a un prodotto specifico o generico per tutta la bottega) e lo
   invia al cliente.

**Cliente (senza login)**
1. Tab "Vetrina" → cerca/sfoglia i prodotti di tutti i venditori.
2. Apre un prodotto → "Ho acquistato: lascia una recensione".
3. Inserisce il codice ricevuto dal venditore, assegna le stelle, scrive
   un commento → la recensione viene pubblicata e il codice viene
   marcato come "usato" (non riutilizzabile).

## Sicurezza e note per la produzione

- Le password dei venditori sono salvate con hash bcrypt, mai in chiaro.
- I codici-acquisto sono a uso singolo: dopo la prima recensione vengono
  invalidati e non possono essere riusati.
- `JWT_SECRET` va impostato a un valore lungo e casuale in produzione
  (es. `openssl rand -hex 32`).
- Il modulo `node:sqlite` e' segnato come "experimental" da Node.js: per
  un volume di traffico molto elevato valuta una migrazione a
  PostgreSQL/MySQL, ma per un marketplace di piccola/media scala va bene.
- Le foto sono limitate a 5MB e solo file immagine (`image/*`).
- Se vuoi rafforzare ulteriormente l'autenticita' degli utenti Telegram,
  puoi validare `initData` (fornito dal WebApp SDK) lato server usando
  `TELEGRAM_BOT_TOKEN`, secondo la procedura ufficiale di Telegram.

## Estensioni possibili

- Notifiche al venditore via bot Telegram quando arriva una nuova recensione.
- Pagina pubblica per ogni venditore con tutti i suoi prodotti.
- Paginazione/filtri avanzati (categoria, fascia di prezzo).
- Upload multiplo di foto per prodotto.
