# Endringslogg – Diktator

Alle vesentlige endringer i prosjektet dokumenteres i denne filen.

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
