# Repz

Persoonlijke 3-daagse trainingstracker (Workout A/B/C). Spec: [FITNESS-APP-SPEC.md](FITNESS-APP-SPEC.md).

**Status: fase 4** — schema-model, datumlogica, logging, progressiegrafieken en
spiergroep-aggregatie op een lichaamssilhouet. Nog geen foto-feedback.

## Opzetten

1. Maak een Firebase-project aan (console.firebase.google.com) en daarin:
   - **Firestore Database** → aanmaken (production mode);
   - **Authentication** → Sign-in method → **Google** aanzetten;
   - **Project settings** → Your apps → **Web app** toevoegen.
2. `cp .env.example .env` en vul de vier `VITE_FIREBASE_*`-waarden in uit de web-app-config.
3. Zet de toegangsregels live: plak `firestore.rules` in Firestore → Rules → Publish
   (of `npx firebase-tools deploy --only firestore:rules`).
4. Gegevens overzetten uit Supabase: zie [Overstap van Supabase](#overstap-van-supabase).
5. `npm install` en `npm run dev`

Zonder `.env` draait de app ook: dan alleen met demo-gegevens.

## Commando's

| | |
|---|---|
| `npm run dev` | dev-server op :5173 |
| `npm run build` | productiebuild naar `dist/` |
| `npm test` | tests van de logica en de demo-bron |
| `npm run migrate` | eenmalig: alle gegevens van Supabase naar Firestore (proefdraai) |
| `npm run migrate -- --write` | idem, maar schrijft echt |

## De planningsregel

Op welke weekdagen je traint stel je in bij **Schema → Planning**; standaard dinsdag,
donderdag en zaterdag. Daar kies je ook hoe de workouts rouleren:

- **Op volgorde**: A → B → C, steeds verder na de laatst geplande workout.
- **Willekeurig per ronde**: elke ronde bevat elke workout precies één keer in een geschudde
  volgorde; na elke volledige ronde (drie sessies bij drie workouts, vier bij vier) wordt
  opnieuw geschud. Een halve ronde wordt eerst afgemaakt, en een ronde begint nooit met de
  workout waarmee de vorige eindigde. Elke sessie krijgt daarvoor een rondenummer (`cycle`).

Wijzig je de planning, dan worden de geplande trainingen vanaf vandaag opnieuw ingedeeld;
trainingen waarin al iets gelogd of beoordeeld is blijven staan. De instelling staat in
`schedule_settings`, de logica in `src/lib/schedule.js` en `src/lib/scheduleSettings.js`.

Mis je een sessie, dan **schuift alles op**: de gemiste sessie wordt je eerstvolgende
training en de rest schuift mee. De volgorde blijft dus altijd intact en je raakt nooit een
workout kwijt. Staat er achterstand open, dan is vandaag meteen een inhaaldag — ook als
vandaag geen reguliere trainingsdag is. Sessies die je bewust op `overgeslagen` zet vervallen
wel; die schuiven niet mee.

De app houdt zes sessies vooruit gepland. Dat gebeurt automatisch bij het laden.

## Structuur

```
firestore.rules       wie wat mag: alleen de eigenaar
src/lib/firebase.js   Firebase-verbinding (auth + Firestore)
src/lib/schedule.js   alle datum- en doorschuiflogica — puur, zonder React of Firebase
src/lib/queries.js    data-toegang: stuurt door naar sources/firebase.js of sources/demo.js
src/screens/Today.js  "wat moet ik vandaag doen"
tests/                tests op schedule.js
```

`schedule.js` is bewust vrij van React en Firebase: de doorschuifregels zijn het enige
niet-triviale stuk in fase 1, en dit maakt ze los testbaar.

## Inloggen en demo

Er is geen inlogscherm vooraf: wie de app opent, ziet meteen de demo, met bovenaan een
balk die zegt dat je moet inloggen om je eigen trainingen op te slaan. De demo is een half
jaar aan voorbeeldtrainingen volgens het echte programma, gemaakt in de browser zelf
(`src/lib/demo/generate.js`, met vaste seed). In de demo pas je bestaande dingen aan: sets loggen, sterren geven, targets en
video's van oefeningen. Dat gaat niet naar de database, maar blijft in `sessionStorage`
staan: herladen behoudt het, de browser sluiten wist het, en een nieuwe dag begint vers.
Het schema ombouwen kan in de demo niet — geen workouts toevoegen, hernoemen, verwijderen
of ordenen, geen oefeningen toevoegen of uit een workout halen, en de planning
(trainingsdagen en volgorde) niet wijzigen; die toont de demo alleen als samenvatting. De
demo-bron weigert dat ook zelf (`lockStructure`), zodat het via een directe link evenmin kan.

Ingelogd staat in dezelfde balk met welk account, met een knop om uit te loggen — op elk
scherm, niet alleen op het scherm van vandaag.

Na inloggen beslissen de **Firestore-regels** wie de echte gegevens ziet, niet de app:
`firestore.rules` laat alleen een Google-account door waarvan het adres (in kleine
letters) als document in de collectie `owners` staat. Anoniem krijgt niets. Een ander
Google-account kan inloggen, maar ziet de demo met een melding dat het geen toegang heeft.
Bij twijfel — de controle mislukt — toont de app ook de demo: liever te weinig dan te veel.

Het eigenaarsadres staat bewust niet in de repository. `npm run migrate -- --write` zet het
erin (`OWNER_EMAIL`); met de hand kan ook: Firestore → collectie `owners` → document-id =
je Google-adres in kleine letters, zonder velden.

Schermen weten niet met welke bron ze praten: `src/lib/queries.js` stuurt elke aanroep
door naar `sources/firebase.js` of `sources/demo.js`, en een test bewaakt dat die twee
precies dezelfde functies hebben.

### Gegevensmodel in Firestore

Eén collectie per vroegere tabel, met dezelfde veldnamen: `exercises`,
`workout_templates`, `template_exercises`, `sessions`, `session_exercises`,
`exercise_logs`, `exercise_feedback` en `schedule_settings` (één document, id `1`).
Firestore kent geen joins en geen unieke sleutels; daarom voegt `sources/firebase.js`
koppelingen zelf samen, en hebben sets (`sessie_oefening_setnummer`), feedback en extra
oefeningen (`sessie_oefening`) een id uit hun sleutel — zo kan er nooit een dubbele
ontstaan. Sorteren gebeurt in de app, dus er zijn geen extra indexen nodig.

### Google-login instellen

1. **Firebase** → Authentication → Sign-in method → Google: aanzetten.
2. **Firebase** → Authentication → Settings → Authorized domains: voeg je Netlify-adres
   toe (`localhost` staat er al).

Inloggen gaat via een popup; lukt die niet (geblokkeerd), dan via een redirect.

### Overstap van Supabase

Eenmalig, met `scripts/migrate-to-firebase.mjs`. Id's blijven gelijk, dus alle
verwijzingen kloppen. Opnieuw draaien is veilig: het overschrijft dezelfde documenten.

1. Firebase → Project settings → Service accounts → **Generate new private key**. Bewaar
   het bestand als `firebase-service-account.json` in de projectmap (staat in `.gitignore`).
2. Zet in `.env`: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project
   Settings → API) en `OWNER_EMAIL` (je Google-adres).
3. `npm run migrate` — proefdraai: telt per tabel, schrijft niets.
4. `npm run migrate -- --write` — zet alles over en maakt jou eigenaar.
5. Netlify-variabelen vervangen (zie Deploy), opnieuw deployen, inloggen, controleren.
6. Daarna: de service-account-sleutel en de Supabase-regels uit `.env` weghalen, en het
   Supabase-project pauzeren of verwijderen.

Deze sleutels omzeilen alle toegangsregels: nooit met `VITE_` ervoor, nooit in Netlify,
nooit committen.

## Stijl, licht en donker

De app gebruikt een navy kaartenstijl: zwevende afgeronde kaarten met zachte schaduw,
blauwe gradient-knoppen, een diagonaal blauw vlak op de achtergrond en Poppins als
lettertype. Onderaan zit een tabbalk met Vandaag, Voortgang en Schema; de actieve tab
staat verhoogd in blauw. Zijschermen (een oefening, oefening toevoegen) hebben een
blauwe terugknop linksboven.

Dit is een bewuste breuk met de oorspronkelijke ontwerpbrief in `FITNESS-APP-SPEC.md`, die
kaarten met schaduw, gradients en een geladen font juist uitsloot.

**Thema.** Standaard volgt de app de telefoon. Met de knop in de balk bovenaan kies je zelf:
Systeem, Licht of Donker. De keuze staat in `localStorage` (`repz.theme`) en wordt vóór de
eerste weergave toegepast, zodat er geen ander thema in beeld flitst. Beide thema's spreken
dezelfde ontwerptaal; alleen de kleuren verschillen.

**Taal.** De app is standaard Engels; de knop `NL`/`EN` in de balk bovenaan wisselt. De
keuze staat in `localStorage` (`repz.locale`). Teksten staan per scherm in
`src/i18n/messages/` als `{ en, nl }`; `useI18n()` geeft `t(sleutel, invulvelden)` en de taal.
Een test bewaakt dat elke tekst in beide talen bestaat, met dezelfde `{invulvelden}`. Datums,
spiergroepen, materiaal, planning en foutmeldingen krijgen de taal als laatste argument.
Wat je zelf invoert blijft zoals je het invoerde: een eigen oefening heet in beide talen
hetzelfde. De bibliotheek heeft Engelse namen (`en` in `catalog.js`) en herkent een
oefening in beide talen als dezelfde. De demo heeft per taal eigen namen en een eigen opslag
(`repz.demo.v2.en` / `.nl`).

**Kleuren.** Alles staat als token in `src/styles/tokens.css`: een lichte reeks op `:root`,
een donkere onder `prefers-color-scheme: dark` en onder `[data-theme="dark"]`. De waarden
zijn nagemeten, niet op het oog gekozen:

- tekst minstens 4,5:1 op het vlak waar hij staat
- witte knoptekst minstens 4,5:1 op beide uiteinden van de blauwe gradient
- sparklines minstens 3:1 op de kaart
- per thema een silhouetschaal die monotoon in lichtheid verloopt, en waarvan de laagste
  stap duidelijk verschilt van een onbelaste spier (ΔE ≥ 8,6); op donker betekent meer
  belasting lichter, op licht donkerder

Nieuwe kleuren horen als token in `tokens.css`, niet hardgecodeerd in een component.

## Eerste gebruik, laadscherm en installeren

**Rondleiding.** Bij het eerste bezoek start op het scherm van vandaag een korte
rondleiding: welkom, een oefeningkaart, een videoknop, en de tabs Voortgang en Schema. Elke stap licht het echte onderdeel uit met een uitlegkaartje erbij. Staat een
onderdeel er niet (geen videoknop, of een rustdag zonder oefeningen), dan wordt die stap
overgeslagen. Overslaan kan altijd, ook met Escape; met de pijltjestoetsen blader je. Of je
hem gezien hebt staat in `localStorage` (`repz.tour.v1`). Onderaan Vandaag staat
"Uitleg bekijken" om hem opnieuw te doorlopen. De stappen staan in `src/data/tourSteps.js`,
de plaatsing van het kaartje in `src/lib/tour.js` (getest).

**Laadscherm.** Het logo — een vette, schuine R met een bliksemsnede — knalt in beeld, het
scherm schokt, er gaat een schokgolf door, REPZ schuift cursief in en het logo gloeit na. Het staat inline in `index.html`, zodat het er is vóór de app geladen is, en verdwijnt
zodra de app weet wat hij moet tonen — maar niet eerder dan na 2,4 seconden, zodat de animatie helemaal te zien is. De
rondleiding wacht tot het laadscherm weg is. Met "minder beweging" aan staat alles stil.

**Installeren als app (PWA).** Repz is te installeren via "Zet op beginscherm" (iPhone,
Safari) of de installatieknop (Android, Chrome). Het manifest, de service worker en de
iconen komen van `vite-plugin-pwa` (zie `vite.config.js`); de iconen staan in
`public/icons/`, met een maskable-variant voor Android.

De service worker bewaart alleen de app zelf offline: code, stijlen, iconen en het
lettertype. **Trainingsgegevens uit Firestore gaan altijd over het netwerk en komen nooit
in de cache.** De demo werkt daardoor volledig offline; eigen gegevens hebben verbinding
nodig. Een nieuwe versie wordt op de achtergrond opgehaald en geldt bij de volgende start.

Let op bij inloggen vanuit de geïnstalleerde app op een iPhone: Google-login opent in een
aparte browser, en iOS geeft de sessie niet altijd terug aan de app op het beginscherm.
Lukt dat niet, log dan eerst in via Safari.

## Deploy (Netlify)

`netlify.toml` legt build (`npm run build`) en publicatiemap (`dist`) vast. De vier
Firebase-variabelen staan er bewust niet in — die horen in **Site configuration →
Environment variables**:

```
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_APP_ID
```

Vite bakt ze tijdens de build in de bundel. Zet je ze later, dan moet je de deploy
opnieuw draaien; een herstart van de site is niet genoeg. Toont de site "Nog niet
verbonden", dan zijn ze niet meegekomen in de build.

## Loggen

Oefeningen staan ingeklapt: een statusrondje, de naam en wat je vorige keer deed. Het
rondje kent vier staten — open, bezig, klaar, overgeslagen — zodat "drie van de vier sets"
zichtbaar anders is dan "nog niets". Tik een oefening aan om te loggen; er staat er één
tegelijk open.

Een sessie met status `gepland` is invulbaar: per set reps en gewicht (of seconden),
met de vorige keer als referentie erboven. Een set wordt opgeslagen zodra het veld de
focus verliest; leegmaken wist hem. Komma en punt zijn allebei een decimaalteken.

"Vorige keer" kijkt naar de oefening, niet naar de workout. Doe je de beenpers in zowel
A als B, dan zie je gewoon de laatste keer dat je hem deed. Via "Eerdere keren" in een
uitgeklapte oefening zie je ter plekke de laatste vijf keer, met datum en workout.

Een sessie afronden zet de status vast; pas daarna schuift het schema op
naar de volgende training. Er staat één sessie per dag: rond je vandaag een ingehaalde sessie
af, dan blijft die vandaag zichtbaar en schuiven alle geplande sessies
door naar de volgende trainingsdagen. Vergeet je op "Sessie afronden" te drukken, dan rondt de app de
sessie vanzelf af zodra de dag voorbij is: een open sessie waarin je sets hebt gelogd of
sterren hebt gegeven, staat de volgende keer dat je de app opent als voltooid op de dag
waarop je er voor het laatst iets in invulde. Alleen "niet gedaan" aanvinken telt daarbij
niet mee.

Terugbladeren naar een eerdere dag toont alleen wat je die dag echt deed; heb je die dag
niets afgerond, dan is het een rustdag. Openstaande sessies horen nooit bij een dag in het
verleden: die schuiven door naar vandaag. Heropen je een eerdere sessie om iets aan te passen,
dan blijft ze op haar eigen dag staan, ook als ze daarna vanzelf weer wordt afgerond.

Wil je in een sessie eenmalig iets extra's doen, gebruik dan "+ Extra oefening (alleen deze
sessie)" onder de oefeningen. Je kiest uit dezelfde lijst als bij Schema, met een eigen target;
de oefening krijgt het label "Extra" en werkt verder als elke andere (sets, vorige keer,
sterren, voortgang). Je workoutschema blijft hetzelfde. Zolang je er nog niets in hebt
gelogd, haal je haar weg met "Uit deze sessie halen".

De workout zelf aanpassen kan ook vanuit een sessie. Bij een extra oefening zet "+ Aan
workout toevoegen" haar vast in de workout, achteraan en met hetzelfde target. Bij een
gewone oefening haalt "Uit workout halen" haar uit de workout. Behaalde resultaten
verdwijnen daarbij nooit: in elke sessie waarin je haar deed, blijft ze staan als extra
(`src/lib/workoutEdit.js`). In de demo staan deze knoppen uit.

Doe je een oefening uit je workout steeds niet? "Vervangen door alternatief" (met "{n}× niet
gedaan" ervoor als je haar oversloeg) opent onderaan een venster met vergelijkbare
oefeningen uit de bibliotheek: ze delen een hoofdspier, meest vergelijkbaar eerst. Kies
eerst het materiaal: alles, losse gewichten, machine of kabel, of zonder hulpmiddelen.
De gekozen oefening komt op dezelfde plek in de workout, met hetzelfde target als de
meetwijze gelijk is. De oude gaat eruit zoals bij "Uit workout halen": haar resultaten
blijven bewaard. Vereist **migratie 008**
(`session_exercises`); in de demo staat deze knop uit.

## Schema aanpassen

Via de tab Schema onderaan. Per workout kun je oefeningen verplaatsen, hun
target aanpassen (sets plus reps of seconden, met een optionele bovengrens) en ze uit de
workout halen. Workouts kun je toevoegen, hernoemen en verwijderen.

**Twee weergaven.** Bovenaan Schema kies je *Workouts* of *Oefeningen*.

- *Workouts*: planning, workouts hernoemen of toevoegen, en per workout welke oefeningen
  erin staan en in welke volgorde. Een oefening haal je eruit met het kruisje (met
  bevestiging); het potloodje brengt je naar die oefening bij Oefeningen.
- *Oefeningen*: elke oefening één keer, met **één target en de video's**, die gelden voor
  elke workout waarin ze staat. Wijzigingen worden **automatisch bewaard** zodra je een veld
  verlaat (alleen als er echt iets veranderd is), en gaan naar al die workouts. Met het
  prullenbakje (zichtbaar zodra je de oefening met het potloodje opent) haal je een oefening uit álle workouts; de oefening en haar logs blijven. Verschilt
  het target nu nog per workout (bijvoorbeeld 4×8 in A en 3×10 in C), dan staat dat erbij en
  trekt de eerste wijziging het gelijk. Een oefening die al in een andere workout staat, neemt bij
  toevoegen dat target over.

**Alternatieven.** Bij *Oefeningen* kies je per oefening één vergelijkbare oefening
(bijvoorbeeld Beenpers ↔ Squat). Suggesties zijn oefeningen die dezelfde primaire spier
trainen, meest vergelijkbaar eerst; zoeken kan in alle eigen en bibliotheekoefeningen (een
bibliotheekoefening die je nog niet hebt wordt dan aangemaakt). Paren zijn symmetrisch. In
een sessie staat bij zo'n oefening "⇄ Wissel naar …"; wisselen kan zolang je voor die
oefening nog niets gelogd hebt, en sets gaan naar de oefening die je echt deed, zodat de
voortgang per oefening klopt. Standaard staat de keuze van de vorige keer in die workout
klaar. Vereist **migratie 007** (`alternative_id` op `exercises`); zonder die migratie
werkt de app gewoon, maar kun je nog geen alternatief bewaren. Logica in
`src/lib/alternatives.js`. In de demo zijn Triceps pushdown en Skull crushers een paar.

**Oefening toevoegen** gaat via keuzelijsten: kies een spiergroep, filter op materiaal
(losse gewichten, machine of kabel, zonder hulpmiddelen) en kies uit de bibliotheek van
zo'n 90 oefeningen in `src/data/catalog.js`. Of zoek op naam. Staat je oefening er niet
tussen, dan maak je een eigen oefening met naam, spiergroepen, materiaal en meetwijze
(kilo's en reps, alleen reps, of seconden).

**Je geschiedenis blijft altijd bewaard.** Een oefening uit een workout halen verwijdert
alleen de koppeling, niet de oefening of haar logs. Een workout verwijderen archiveert hem:
afgeronde trainingen blijven, alleen zijn geplande sessies vervallen. Kies je een oefening
uit de bibliotheek die je al hebt (op sleutel of naam), dan wordt dat dezelfde oefening en
loopt de grafiek door.

Ingelogd worden wijzigingen bewaard. In de demo pas je alleen targets en video's van bestaande oefeningen aan, tot je de browser sluit. Aanpassen gaat via het potloodje naast een oefening.

## Spieren van vandaag

Boven de oefeningen staat een klein silhouet (voor- en achterkant) met de spiergroepen die
de training van die dag raakt, met twee doorlopende verlopen:

- **nog niets gedaan:** amber, sterker naarmate de spier vandaag meer nadruk krijgt (geplande
  gewogen sets, zie hieronder)
- **begonnen:** van lichtblauw naar blauw, naar het deel van de gewogen sets dat af is

Ernaast loopt de teller "3 van 12 getraind" op, met de spiergroepen die nog te gaan zijn,
zwaarste nadruk eerst. Een spiergroep telt als getraind zodra al het **primaire en
secundaire** werk ervoor af is; tertiaire belasting in een oefening die nog open staat,
houdt hem niet tegen (hij kleurt dan ook volledig). Spieren die vandaag alleen tertiair
meedoen, kleuren wel mee maar tellen niet mee in de teller. Overgeslagen oefeningen tellen niet mee; sets boven het target ook
niet. Logica in `src/lib/todayMuscles.js`; kleuren als tokens `--today-planned`,
`--today-busy` en `--today-done`, gemengd met `color-mix` zodat ze met het thema meegaan.

## Primaire, secundaire en tertiaire spieren

Elke oefening belast spieren ongelijk. Per spier telt een set daarom naar rol: **primair ×1,
secundair ×0,5, tertiair ×0,25**. Dat geldt voor Voortgang (gewogen sets en volume per
spiergroep, en de kleur van het silhouet), voor Vandaag (nadruk en voortgang) en voor de
lijstjes per spiergroep, waar bij elke oefening de rol staat. Het oefeningscherm toont de
spieren per rol.

De verdeling staat in `src/data/muscleRoles.js` als `'primair | secundair | tertiair'`, per
bibliotheeksleutel, plus aliassen voor programmanamen. `src/lib/muscleWeights.js` zoekt hem
op: eerst `muscle_roles` op de oefening (voor later), dan `catalog_key`, dan de naam in
beide talen; anders geldt de eerste spiergroep als primair en de rest als secundair — dat
geldt dus voor eigen oefeningen. Tests bewaken dat elke bibliotheek- en programmaoefening
een verdeling heeft die haar spiergroepen dekt.

Het lijntje naast een spiergroep toont gewogen sets **per afgeronde week** (maandag tot en
met zondag), niet per training: door de rotatie krijgt een spier op de ene workout veel
meer sets dan op de andere, waardoor een lijn per training schommelt zonder dat er iets
verandert. De lopende week telt niet mee; weken zonder training tellen als 0
(`muscleWeeklySeries` in `src/lib/muscles.js`).

Het silhouet in Voortgang kleurt doorlopend (geen vijf stappen meer) tussen `--ramp-1` en
`--ramp-5`.

## Hoe ging het?

Onder de sets van een oefening geef je met 1 tot 5 sterren aan hoe het ging, met eventueel
een toelichting. Sterren worden direct bewaard, de toelichting zodra je het veld verlaat.
Nog een keer op dezelfde ster tikken wist de beoordeling. Ingeklapt staat de beoordeling
klein onder de naam, en bij de volgende keer zie je hoe het toen ging.

Dit staat per oefening per sessie in `exercise_feedback`. Het oude opmerkingenvak onder
de hele sessie is weg; opmerkingen die al op een set stonden ("Ging net!") heeft
migratie 005 meegenomen.

## Video's

In het schema kun je per oefening maximaal drie YouTube-links opslaan. Je begint met één veld; na elke ingevulde link verschijnt er één bij. Herkend worden: gewone links,
youtu.be, Shorts en embed-links worden herkend (`src/lib/youtube.js`). De video's horen
bij de oefening zelf, dus je ziet ze in elke workout waar die oefening in staat.

Op het scherm van vandaag staan kleine afspeelknopjes rechts op de oefeningkaart. Een
tik opent de video in een venster boven de app, via youtube-nocookie. Shorts krijgen een
staand venster. Sluiten met de knop, Escape of een tik ernaast.

## Voortgang

"Voortgang" opent met het lichaamssilhouet. Daaronder staat elke spiergroep als een
ingeklapte regel met een sparkline en het totaal — je ziet het verloop dus zonder iets
open te klappen. Tik een regel aan en ze klapt de oefeningen uit, op haar plek; er staat
er één tegelijk open. Het scherm scrollt daarbij niet.

Tik je een spier aan op het silhouet, dan verschijnt onderaan een compact venster en blijft
het lichaam in beeld. Bij een getrainde spiergroep staan daarin de oefeningen met hun
verloop. Heb je in de gekozen periode niets voor die spier gedaan, dan stelt het venster
oefeningen uit de bibliotheek voor (hoofdspier eerst), met per oefening in welke workout ze
al staat. Een andere spier aantikken wisselt de inhoud; dezelfde nog eens, ✕ of Escape sluit.
Uitleg over de cijfers staat achter het ⓘ-knopje naast de kleurbalk.

Per oefening: een sparkline, waar je nu staat en het verschil sinds de eerste keer. Tik
de oefening aan voor de volledige grafieken en een tabel met alle sets. Tijdgebaseerde
oefeningen tonen de langste set in plaats van gewicht.

Zodra het silhouet uit beeld is, verschijnt rechtsonder een knop terug naar het
totaaloverzicht.

De sparklines zijn lijnen en geen staven: bij een lijn mag de as afgekapt worden, dus een
stap van 12 naar 14 kg is zichtbaar. Bij staven zou dat de hoogte laten liegen. De precieze
waarde staat als getal ernaast.

De grafieken tonen één reeks in één kleur, zonder legenda — de titel zegt al wat er
staat. De y-as begint bewust niet bij nul: bij een lijngrafiek is het verschil tussen
59 en 79 kg de informatie, en die verdwijnt als de as bij nul begint. Elk punt is
bereikbaar met muis én toetsenbord, en dezelfde cijfers staan in de tabel eronder,
zodat niets alleen achter een hover zit.

## Spiergroepen

Het silhouet toont voor- en achterkant, waarin elke spiergroep gekleurd is naar hoe zwaar
hij belast is. Een gekozen groep staat in de URL (`?voortgang=triceps`), dus een selectie
is deelbaar en opent meteen op de juiste plek.

**Sets is de standaardmaat, niet kilo's.** Volume in kg is binnen één oefening een
prima maat voor vooruitgang, maar tussen spiergroepen misleidend: in de huidige data
hebben benen en triceps bijna hetzelfde kg-volume (6602 om 6496) terwijl benen 9 sets
kreeg en triceps 39. Een beenpers verplaatst meer gewicht dan een curl door anatomie,
niet door inspanning. Beide maten zitten erin; het scherm waarschuwt bij kilo's.

Een oefening telt volledig mee voor elke spiergroep die eraan meedoet. Het totaal over
alle groepen is daarom hoger dan het werkelijke werk — de vergelijking tússen groepen
is wat deze cijfers dragen, niet de som.

De kleurschaal is één tint van licht naar donker, met monotoon dalende lichtheid, zodat
de volgorde afleesbaar is zonder de kleuren te kennen.

Het silhouet komt van [react-body-highlighter](https://github.com/giavinh79/react-body-highlighter)
(MIT, ~20 kB): echte spierregio's in plaats van een eigen abstractie. De aggregatie blijft
van ons — de component kleurt op `frequency`, en daar voeren we de stap van onze eigen
schaal in. Twee beperkingen van die component: de polygonen zijn alleen met de muis te
bedienen en ze dragen geen selectiestaat. Daarom is de tabel eronder ook een selecteerbare
lijst; die is wel met het toetsenbord te bedienen en markeert de gekozen groep.

**Spiersleutels zijn Engels, labels Nederlands.** `exercises.muscle_groups` bevat de
sleutels die de component kent (`chest`, `upper-back`, `front-deltoids`, …); `src/lib/muscleLabels.js`
vertaalt die naar wat het scherm toont. Bij een nieuwe oefening moet je die sleutels
gebruiken, anders kleurt het silhouet niets.

## Nog te doen

- Fase 5: AI-feedback op voortgangsfoto's
- Target voor "Hanging leg raises of buikspier crunch" staat op 3x15; die kwam niet uit
  de bron en is een plaatshouder.

Met `?date=2026-09-15` open je het scherm op een andere dag — handig om de
doorschuiflogica te bekijken zonder te wachten.
