# Changelog PhotoCloud

Tutte le modifiche rilevanti di PhotoCloud sono documentate in questo file.

## [1.6.0] - Android versionCode 38

### Aggiunto (Web `/v2` & Android — Zero-Knowledge E2EE)
- **Preferiti 1-tap & Barra Filtri Rapidi (`src/client/v2-app/main.ts`, `ZkV2VaultScreen.kt`)**:
  - Toggle cuore diretto sulle schede della galleria con aggiornamento ottimistico e rollback automatico in caso di errore di rete.
  - Barra filtri rapidi segmentata (`Tutti`, `Preferiti (N)`, `Foto`, `Video`, `Documenti`) sincronizzata con la ricerca istantanea in RAM.
- **Tag cifrati (`#tag`) & Note cifrate E2EE (`src/lib/zk/metaAndDedup.ts`, `src/lib/vaultMemoriesAndTags.ts`, `ZkMetaAndThumbGenerator.kt`, `ZkVaultMemoriesAndTags.kt`)**:
  - Campi opzionali retrocompatibili `tags?: string[]` e `notes?: string` cifrati client-side dentro `encMeta` (AES-256-GCM), senza alcuna modifica allo schema del server né esposizione di metadati in chiaro.
  - Barra filtri `#tag (N)` interattiva in galleria, supporto ricerca `#tag` e testo nelle note, e visualizzazione pulita di tag cliccabili e note nel Lightbox/Viewer.
- **Rinomina file & Data di scatto (`src/client/v2-app/itemDetailsModal.ts`, `ZkV2VaultScreen.kt`, `ZkVaultRepository.kt`)**:
  - Modale/dialogo **Rinomina & Tag** accessibile dal visualizzatore per rinominare file preservando automaticamente l'estensione, regolare la data di scatto (`takenAt`), aggiungere/rimuovere tag con suggerimenti dal vault e modificare note cifrate (fino a 500 caratteri).
- **Ricordi («In questo giorno») 100% Client-Side**:
  - Motore deterministico in RAM che genera raccolte `N anni fa` (con gestione anno bisestile 29 febbraio), `In questi giorni negli anni` (±3 giorni), `I tuoi preferiti` e `Momenti recenti`, presentate come striscia fotografica in cima alla galleria con vista dedicata e ritorno rapido `← Galleria`.

## [1.5.5] - Android versionCode 37

### Aggiunto & Migliorato (Solo Ritaglio Immagine)
- **Accesso diretto "Ritaglia" con 1 tap (`ZkV2VaultScreen.kt`, `src/client/v2-app/main.ts`)**:
  - Aggiunto pulsante dedicato **Ritaglia** direttamente nella barra azioni del visualizzatore foto (accanto a Modifica Foto) sia su Android (`Icons.Default.Crop`) che su Web `/v2` (`#btn-lightbox-crop`), per aprire subito l'editor nella scheda Ritaglia.
- **Ritaglio stile galleria moderna, responsivo e fluido a 120fps (`ZkV2PhotoEditorDialog.kt`, `src/client/v2-app/photoEditorModal.ts`, `public/v2/app.css`, `src/lib/photoEditorMath.ts`)**:
  - Eliminata la ri-renderizzazione della Bitmap/Canvas ad ogni frame di trascinamento in modalità Ritaglia: ora il drag aggiorna esclusivamente l'overlay di ritaglio con latenza zero e massima fluidità.
  - Nuovo overlay moderno con staffe bianche a **L** sui 4 angoli, barre centrali sui 4 lati (aree touch generose da `36dp`/`40px`), maschera esterna che si scurisce durante il trascinamento, griglia dei terzi ad alta leggibilità, feedback aptico su Android (`HapticFeedbackType.TextHandleMove`) e badge flottante live con le dimensioni esatte in pixel (`larghezza × altezza px`).
  - Aggiunte **8 proporzioni pronte all'uso** scorrevoli orizzontalmente (`Libero`, `Originale`, `1:1`, `4:3`, `3:4`, `4:5`, `16:9`, `9:16`) con matematica di blocco proporzioni rigorosamente ancorata all'angolo/lato opposto ai bordi dell'immagine, più il tasto rapido **Azzera ritaglio** che ripristina solo la selezione di ritaglio senza toccare le altre regolazioni.

## [1.5.4] - Android versionCode 36

### Corretto
- **Accesso → Galleria vuota / errore non autenticato fino al refresh manuale (Android `ZkSessionManager.kt`, `ZkV2AuthScreen.kt`, `ZkV2VaultScreen.kt`)**:
  - Risolta la race condition allo sblocco (in particolare sblocco biometrico a freddo) in cui `ZkV2VaultScreen` veniva montata non appena `isUnlocked` diventava `true`, avviando `refreshAll()` prima del completamento di `POST /api/v2/login` (cookie `photocloud_v2_sid` non ancora impostato → HTTP `401 UNAUTHENTICATED` e galleria vuota fino al tap manuale su Aggiorna).
  - Aggiunti `isHttpSessionReady` e `httpSessionGeneration` a `ZkSessionSnapshot`: la schermata di accesso mostra un breve stato `"Accesso sicuro in corso..."` finché la sessione HTTP non è pronta, e la galleria si sincronizza automaticamente ad ogni nuova sessione HTTP.
  - Aggiunto auto-recovery trasparente su HTTP `401` dentro `refreshAll()` (con cancellazione di eventuali richieste obsolete in volo) e rinnovo da `authSecret` in RAM o envelope biometrico.
  - Aggiunto indicatore esplicito di stato connesso nella TopAppBar della galleria (`Connesso · <username>` con pallino verde attivo).
- **Fix compilazione Android Editor Foto (`ZkV2PhotoEditorDialog.kt`)**:
  - Allineate le chiamate di salvataggio a `replaceItemWithEditedBytes` e `uploadEditedCopyBytes` con rigenerazione delle miniature cifrate `320px`/`1280px` e zeroizzazione sicura dei buffer plaintext.

## [1.5.3] - Android versionCode 35

### Riscritto & Migliorato
- **Nuovo Pinch-to-Zoom (Android `ZkV2VaultScreen.kt` & Web `/v2` `main.ts` + `zoomPanMath.ts`)**:
  - Zoom fluido centrato sul punto focale (`1×–5×`) sia su gesto multi-touch a due dita che su rotellina/trackpad.
  - Doppio tap / doppio click immediato `1× ↔ 2.5×` centrato sul punto toccato, pan strettamente vincolato ai bordi dell'immagine e controlli zoom discreti (`−`, `%`, `+`, `Adatta`) + scorciatoie da tastiera (`+`, `-`, `0`, `Esc`).
- **Nuovo Editor Foto E2EE (Android `ZkV2PhotoEditorDialog.kt` & Web `/v2` `photoEditorModal.ts`)**:
  - Interfaccia minimalista darkroom (`#050505`) divisa in 3 schede chiare (**Filtri**, **Regola**, **Ritaglia**).
  - Anteprime reali live della foto per ogni filtro (`Originale`, `Vivido`, `B&N`, `Seppia`, `Cinema`, `Freddo`, `Vintage`).
  - Ritaglio interattivo diretto sull'immagine con maschera esterna scura, maniglie agli angoli/bordi, griglia dei terzi, rotazione `-90°/+90°`, specchiatura e proporzioni preimpostate (`Libero`, `1:1`, `4:3`, `4:5`, `16:9`).
  - Regolazioni fluide a 60fps (preview scalata + `requestAnimationFrame` su Web; selettore singolo parametro + slider ampio su Android), azzeramento rapido del singolo valore, confronta con originale (tap o pressione prolungata) e `Undo/Redo`.

### Corretto (Audit Lifecycle, Auto-Lock & Permessi)
- **Android (`AndroidManifest.xml`, `MainActivity.kt`, `ZkV2AuthScreen.kt`, `ZkV2VaultScreen.kt`)**:
  - Aggiunti `uiMode|smallestScreenSize|density|fontScale` in `configChanges` di `MainActivity` per impedire la ricreazione dell'Activity (e la perdita della sessione sbloccata) su cambio tema chiaro/scuro, split-screen o cambio densità.
  - Persistite in `SharedPreferences` le impostazioni di Auto-Lock (`zk_auto_lock_timeout_ms` e `zk_lock_on_background`) con ripristino automatico all'avvio.
  - Protetti con guardia `beginTransientExternalActivity()` l'attivazione biometrica (`executeBiometricEnroll`) e l'avvio dell'installer APK di aggiornamento (`AppAutoUpdater.promptInstallApk`).
  - Aggiunta richiesta esplicita dei permessi runtime media/notifiche (`RequestMultiplePermissions`) quando si attiva l'Auto-Backup Zero-Knowledge v2.
  - Aggiunto heartbeat di attività (`TouchActivity`) durante la riproduzione video cifrata in streaming e durante l'editing foto.
- **Web App `/v2` (`src/client/zk-sdk/client.ts`, `src/client/v2-app/main.ts`)**:
  - Estesa la protezione `activeTransfersCount` da solo upload a tutti i trasferimenti attivi (`downloadBlobToBytes`, `downloadBlobRange`, `exportZipStream`).
  - Aggiunti listener globali throttled (`pointerdown`, `keydown`, `wheel`) + heartbeat su `<video>` (`play`/`timeupdate`) e fallback su `window.focus` alla chiusura del selettore file mobile.

## [1.5.2] - Android versionCode 34

### Corretto
- **Fix loop Caricamento File -> Schermata Login su Android (`ZkSessionManager.kt`, `MainActivity.kt`, `ZkV2VaultScreen.kt`, `ZkV2AuthScreen.kt`, `ZkTransferManager.kt`)**:
  - Risolto il blocco immediato del vault (`onStop()` -> `onAppBackgrounded()`) all'apertura del selettore file di sistema (`OpenMultipleDocuments`), dell'esportazione File Chiave SAF (`CreateDocument`) e del selettore di apertura esterna (`Intent.createChooser`), che azzerava le chiavi in RAM e riportava l'utente alla schermata di login in loop al ritorno nell'app.
  - Introdotta guardia temporanea `beginTransientExternalActivity()` / `endTransientExternalActivity()` con riarmo automatico al ritorno (`ActivityResult` e `MainActivity.onResume()`) e finestra di sicurezza massima, preservando il blocco immediato quando l'app viene messa realmente in background.
  - Aggiunto heartbeat di attività durante l'avanzamento degli upload in `ZkTransferManager` per impedire il blocco per inattività durante caricamenti di file grandi.
- **Hardening upload Web App `/v2` (`src/client/zk-sdk/client.ts`, `src/client/v2-app/main.ts`)**:
  - Differito l'auto-lock durante la selezione file e per tutta la durata degli upload multi-chunk (con aggiornamento `touchActivity()` per chunk) e aggiunto reset di `#vault-upload-input` al termine del caricamento.

## [1.5.1] - Android versionCode 33

### Corretto & Rafforzato
- **Pulizia file `.part` / `.tmp` orfani all'avvio (`src/lib/hashIndex.ts`, `server.ts`)**: aggiunto `cleanupOrphanTempFiles(...)` eseguito allo startup del server (rimozione immediata di eventuali `temp_uploads/chunked_*.part` rimasti da un riavvio a metà upload quando la Map in memoria è vuota) e durante lo sweep TTL periodico; migliorata anche la pulizia se l'allocazione iniziale di `/api/upload/chunked/init` fallisce.
- **Checksum SHA-256 obbligatorio per Backup Automatico (`server.ts`, `AutoBackupLogic.kt`, `AutoBackupWorker.kt`, `PhotoCloudApiClient.kt`)**:
  - `POST /api/upload/chunked/init` rifiuta con `400` richieste di backup automatico (`X-Backup-Origin: auto` o `backupOrigin: "auto"`) prive di `sha256` valido (64 hex), o richieste con `sha256` malformato.
  - `POST /upload` accetta e verifica end-to-end `sha256[]` quando inviato dal client (rimuovendo il file scritto e rispondendo `400` in caso di mismatch).
  - Su Android, `AutoBackupWorker` valida sempre gli hash con `AutoBackupLogic.isValidSha256Hex(...)` e `PhotoCloudApiClient.uploadAutoBackupCandidate` invia sempre `sha256` sia su `/api/upload/chunked/init` che come campo `sha256[]` su `POST /upload?skipList=1`.
- **Fix Compilazione Android Release (`PhotoCloudApiClient.kt`, `AutoBackupWorker.kt`, `MainActivity.kt`)**:
  - Rimosso `/*` annidato nel commento KDoc di `PhotoCloudApiClient.kt` che causava `:app:kspReleaseKotlin FAILED`.
  - Corretto `apiClient.syncGallerySession()` in `AutoBackupWorker.kt` e sostituite le chiamate `SettingsToggleRow` con `SettingsSwitchRow(title, subtitle, ...)` in `MainActivity.kt`.

## [1.5.0] - Android versionCode 32

### Aggiunto (Funzionalità B — Cache Persistente Miniature)
- **Server (`src/lib/thumbCache.ts`, `server.ts`)**:
  - Cache persistente su disco per utente sotto `user_media/<utente>/.thumbs/` cifrata con `AES-256-GCM` per le varianti `thumb` (`320px` lato lungo) e `large` (`1280px` lato lungo) in formato JPEG `q=80`.
  - Negativa cache con TTL sui file non renderizzabili, deduplicazione delle richieste concorrenti in volo, coda GPU/CPU con Jimp ed eviction LRU automatica governata da `THUMB_CACHE_MAX_MB` (default `512` MB).
  - Header HTTP `Cache-Control: private, max-age=604800`, `ETag` e risposta `304 Not Modified` su `GET /media/:filename?preview=thumb|large`.
  - Nuovi endpoint: `PUT /api/thumbs/:filename` (caricamento poster miniature JPEG da Android per i video), `GET /api/thumbs/stats` e `POST /api/thumbs/rebuild`.
  - Invalidazione automatica su `/api/media/edit` (`overwrite`), spostamento nel Cestino, ripristino ed eliminazione definitiva / svuota cestino.
- **Web App & SPA (`static/scripts/*`, `src/components/*`, `templates/base.html`)**:
  - Griglia con `loading="lazy"`, `decoding="async"` e `hasThumb` per mostrare anteprime `<img>` anche sui video con poster salvato.
  - Lightbox progressivo: carica subito `?preview=large` (1280px) e passa automaticamente all'immagine originale completa al superamento di `1.15x` di zoom o su download.
  - Nuova card **Cache miniature** nelle Impostazioni Web con dimensione occupata, varianti e pulsante **Ricostruisci cache**.
- **Android (`PhotoCloudApiClient.kt`, `MainActivity.kt`)**:
  - Cache miniature dedicata su disco `thumb_cache/` con eviction LRU e limite configurabile (`64 / 150 / 300 / 512 MB`, default `150 MB`).
  - Griglia con varianti `?preview=thumb` ed estrazione automatica locale dei fotogrammi video con upload verso `PUT /api/thumbs/:filename`.
  - `NativeLightboxModal` mostra rapidamente `?preview=large` prima di caricare l'originale ad alta risoluzione; aggiunta card **Cache miniature** in `NativeSettingsScreen`.

### Aggiunto (Funzionalità A — Backup Automatico Camera Roll Android)
- **Server (`src/lib/crypto.ts`, `src/lib/hashIndex.ts`, `server.ts`)**:
  - Crittografia/verifica streaming a blocchi da `64 KB` (`encryptFileStream`, `decryptFileSha256Stream`) compatibile al 100% con i file `PhotoCloud-GCM-v1` esistenti e legacy `AES-256-CFB`.
  - Indice persistente atomico `.hashes.json` dei soli file **attivi** (il Cestino viene escluso, così i file cestinati vengono ricaricati dal backup automatico).
  - Nuovo endpoint `POST /api/backup/check` per deduplica SHA-256 e lettura `maxUploadMb`.
  - Nuovi endpoint chunked streaming: `POST /api/upload/chunked/init`, `PUT /api/upload/chunked/:uploadId/:chunkIndex`, `POST /api/upload/chunked/:uploadId/complete` con limite configurabile `MAX_UPLOAD_MB` (default `2048 MB`), `X-Backup-Origin: auto` (silenzia push automatici) e conservazione `timestamp` originale.
- **Android (`PhotoAiDatabase.kt`, `AutoBackupLogic.kt`, `AutoBackupWorker.kt`, `PhotoCloudApiClient.kt`, `MainActivity.kt`, `AndroidManifest.xml`)**:
  - Migrazione Room `1 -> 2` (`MIGRATION_1_2`) con tabella persistente `backup_state` senza perdita dell'indice AI `photo_ai_categories`.
  - `AutoBackupWorker` (`WorkManager`) con `ForegroundInfo` di tipo `dataSync`, azioni notifica **Pausa / Annulla**, pianificazione periodica + `ContentUriTrigger`, streaming SHA-256 `64 KB`, upload chunked `8 MB` oltre `24 MB` con retry per-chunk, e accodamento automatico di `PhotoAiIndexingWorker`.
  - Card **Backup automatico** nelle Impostazioni Android con selettore cartelle MediaStore (`Camera` predefinita), filtro foto/video, `Solo nuovi elementi da ora` vs `Intera libreria`, vincoli Wi-Fi/ricarica/risparmio energetico, limite video e finestra di conferma obbligatoria su URL `http://`.

### Checklist Verifica Manuale Android (12 / 13 / 14 / 15)
- **Android 12 (API 31–32)**: concede `READ_EXTERNAL_STORAGE`; verifica caricamento miniature cache e backup automatico in background (`Camera`).
- **Android 13 (API 33)**: concede `READ_MEDIA_IMAGES` + `READ_MEDIA_VIDEO` + `POST_NOTIFICATIONS`; verifica notifica foreground `dataSync` con pulsanti **Pausa / Annulla**.
- **Android 14 (API 34)**: prova sia *Consenti tutte* sia *Seleziona foto e video* (`READ_MEDIA_VISUAL_USER_SELECTED`), verificando la comparsa del banner di avviso accesso parziale in Impostazioni.
- **Android 15 (API 35 — targetSdk 35)**: verifica conformità `FOREGROUND_SERVICE_DATA_SYNC`, comportamento con Risparmio Energetico attivo, backup file video > 24 MB tramite `/api/upload/chunked/*` e ri-upload dopo spostamento del file nel Cestino sul server.
