# Endringslogg – Diktator

Alle vesentlige endringer i prosjektet dokumenteres i denne filen.

## [1.3.0] – 2026-12-24

### Endret
- **Taktilt nordisk feltinstrument-design:** Gjennomført visuell løft med varm, dempet lys sandbakgrunn (`#F2ECE1`), opphøyd papirark (`#FBF8F3`), tynne hårlinjer, myke skygger og presis typografi med tabulær monospace for `GBNR`, status og ordteller.
- **Maskinvareinspirert hovedknapp og bunnrad:** Utformet skulpturell `START DIKTERING` / `STOPP`-knapp med taktil trykkdybde, dempet skogsgrønn/terrakotta-finish, rolig pustende glød og 3-søylers stemmeaktivitet under opptak, samt ren 3-knapps bunnrad (`Del`, `Kopier`, `Tøm`) med minimalistiske SVG-ikoner.
- **Hurtigvalg og stabil forhåndsvisning:** Paret taktile pilleknapper (`+ Avsnitt`, `+ Punkt`, `Angre`) direkte med skrivearket og gjort talevisningsstripen i bunnen rolig og høyde-stabil uten layout-hopp.
- **Manifest, ikon og Service Worker (`diktator-shell-v1.3.0`):** Synkronisert `manifest.webmanifest` og finpusset `icon.svg` til ny sand- og skogsgrønn palett, samt oppgradert Service Worker-buffer til `diktator-shell-v1.3.0` med nettverk-først.

### Lagt til
- **Rolig «plopp»-lydtilbakemelding (`SoundFX`):** Lagt til avhengighetsfri Web Audio API-lydmodul med lav, organisk «plopp»-lyd ved start (oppadgående), stopp (nedadgående) og diskret mikro-klikk ved hurtigknapper, `Kopier` og `Del`.
- **Dempeknapp i toppfeltet:** Lagt til diskret høyttalerikon (`Lyd på` / `Lyd av`) i instrumentlinjen som lagres lokalt i `localStorage` (`diktator_v1_sound_enabled`, på som standard).

## [1.2.0] – 2026-12-24

### Fjernet
- **Google Disk-integrasjon og innstillinger:** Fjernet knappen `Til Disk`, tannhjulknappen i toppfeltet, innstillingsdialogen og all Apps Script-kode. Eventuelle tidligere lagrede Disk-innstillinger (`diktator_v1_drive_settings`) slettes automatisk ved oppstart uten å røre lagret kladd.

### Endret
- **Forenklet 3-knapps handlingsrad:** Gjenopprettet jevn 3-kolonners bunnrad med `Del` i dus fjordblå (`#3B627E`), `Kopier` i sekundær sandfarge og `Tøm` med dempet terrakottakant, samtidig som hele den duse varme sandpaletten (60-30-10) er beholdt.
- **Oppdatert personvernhint:** Presisert at notater uten personnavn kan deles manuelt (f.eks. Google Keep), mens notater med personnavn deles til Teams eller OneDrive.
- **Nettverk-først i Service Worker (`diktator-shell-v1.2.0`):** Endret samme-opphav `GET`-håndtering til nettverk-først med hurtigbuffer som reserve ved manglende dekning, slik at installerte mobil-PWA-er oppdateres mer pålitelig.
- **Dokumentasjon:** Oppdatert `SPEC.md` til v1.2 uten Google Disk/innstillinger og med nettverk-først hurtigbufferstrategi.

## [1.1.0] – 2026-12-24

### Endret
- **Dus, varm sandpalett (60-30-10):** Erstattet skarpe dagslysfarger med en dempet nordisk sandpalett (`#F4EFE6`, `#FAF7F2`, `#EAE2D3`, `#D6CCB8`, `#2C2925`, `#5E584F`) og semantiske aksenter i dus skogsgrønn (`#3D6B52`), terrakotta (`#A94438`) og fjordblå (`#3B627E`) med høy WCAG-lesbarhet utendørs. Oppdatert `theme-color`, `manifest.webmanifest` og appikon (`icon.svg`) i samme stil.
- **Oppdatert handlingsrad i bunnen:** Utvidet til fire lettleste mobilknapper (`Til Disk`, `Del`, `Kopier`, `Tøm`) tilpasset `390px` skjermbredde uten tekstbryting.
- **PWA-hurtigbuffer (`diktator-shell-v1.1.0`):** Oppdatert Service Worker-versjon med `self.skipWaiting()` og automatisk sletting av eldre buffere slik at installerte Android-PWA-er får v1.1.0 umiddelbart ved oppdatering.

### Lagt til
- **Ett-trykks lagring til Google Disk (`Til Disk`):** Sender feltnotat (`{ token, gbnr, text }`) direkte til brukerens egen Google Apps Script Web App (`jobb > diktator`) via CORS-sikker `POST` (`text/plain;charset=utf-8`), med lastestatus (`Lagrer…`), haptisk bekreftelse ved lagring og trygg feilhåndtering som aldri sletter kladden.
- **Lokal innstillingsmodal:** Lagt til tannhjulknapp i toppfeltet for å konfigurere Apps Script Web App-URL og hemmelig nøkkel (med vis/skjul-bryter), lagret utelukkende lokalt i nettleserens `localStorage`.
- **Dokumentasjon:** Oppdatert `SPEC.md` med fargesystem, innstillingslagring og Google Apps Script-protokoll.

## [1.0.0] – 2026-12-23

### Lagt til
- **Feltdiktering på norsk (`nb-NO`):** Web Speech API-integrasjon tilpasset Android Chrome med fortløpende forhåndsvisning av uferdig tale, automatisk omstart ved opphold og beskyttelse mot dupliserte fraser.
- **Utendørs mobilgrensesnitt (`100dvh`):** Høy kontrast for dagslys, kompakt toppfelt med valgfritt `Gbnr`-felt, statusmerke (`Klar`, `Lytter…`, `Feil`, `Ikke støttet`) og løpende ordteller.
- **Enhåndsbetjening i tommelsonen:** Stor `START DIKTERING` / `STOPP`-knapp med haptisk tilbakemelding og pulserende opptaksramme, samt hurtigknapper for `+ Avsnitt`, `+ Punkt` og `Angre siste` uten å åpne skjermtastaturet.
- **Deling, kopiering og sikker tømming:** `Del til Keep` med formatert `Gbnr`-overskrift og datomerking (med automatisk utklippstavle-reserve når deling ikke støttes), `Kopier`-knapp og bekreftelsesdialog før tømming av notat.
- **Lokal lagring og skjermvåkenhet:** Automatisk lagring av `Gbnr` og notat i `localStorage`, samt Screen Wake Lock som hindrer skjermen i å slukne under diktering.
- **PWA og frakoblet støtte:** `manifest.webmanifest`, vektorikon (`icon.svg`) og Service Worker (`sw.js`) med relative `./`-stier klar for GitHub Pages og installasjon på hjemskjermen.
- **Personvernpåminnelse:** Diskret infolinje om at feltnotater med personnavn skal deles til Teams/OneDrive i stedet for privat Google Keep.
- **Teknisk spesifikasjon:** Opprettet `SPEC.md` med arkitektur, tilstandshåndtering og eksportformat.
