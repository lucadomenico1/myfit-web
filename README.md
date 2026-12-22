# MyFit web (iPhone e qualsiasi browser)

Versione web di MyFit, con tutto ciò che un browser permette:
- Allenamento: schede con range e recupero, programma settimanale, tipi di serie, RPE, note, superserie, calcolatori dischi e massimale, storico e record
- Dieta: diario per pasti, 188 alimenti offline, Open Food Facts, codici a barre, porzioni, pasti salvati, ricette, acqua, micronutrienti, obiettivi, TDEE e TDEE adattivo
- Progressi: volume per muscolo e distretti, andamento, deload, calendario, report mensile, grafici per esercizio; peso con tendenza, misure, foto private
- Amici: feed, like, commenti, classifica, novità
- Dati: esportazione CSV, backup e ripristino

Non disponibili nel browser: passi/Salute, widget, notifiche a schermo spento.
Usa lo stesso progetto Supabase dell'app Android (stesse tabelle `profiles`, `friendships`, `posts`, `likes`, `comments`).

- Schede, storico e impostazioni stanno sul telefono e vengono copiati nel bucket privato `backups/<id utente>/web-state.json`.
- La chiave nel codice è quella *pubblicabile* di Supabase: è fatta per stare nelle app, la sicurezza la fanno le regole RLS.

## Sviluppo
```
npm install
npm run dev      # prova in locale
npm run build    # crea il sito nella cartella docs/
```
`harness.html` + `test/` servono solo per provare l'allenamento in locale senza accesso.

## Installazione su iPhone
Safari → Condividi → Aggiungi alla schermata Home.
