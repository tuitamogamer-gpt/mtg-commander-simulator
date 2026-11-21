# Commander Live na Hostinger VPS-u

Server za Live sobe (multiplejer) radi na Hostinger VPS-u od 21. 11. 2026.
Ovde piše šta je postavljeno, kako se održava i kako se menja. Engleski opis
arhitekture je u [deployment.md](deployment.md).

## Šta je postavljeno

| | |
| --- | --- |
| VPS | KVM 2 (2 jezgra, 8 GB memorije, 100 GB diska), ID `2181042` |
| Lokacija | Düsseldorf |
| Sistem | Ubuntu 24.04 with Docker |
| Ime servera | `srv2181042.hstgr.cloud` (IP `2.24.150.29`) |
| Adresa za sobe | `wss://srv2181042.hstgr.cloud/api/ws` |
| Provera zdravlja | `https://srv2181042.hstgr.cloud/api/ws` |
| Docker projekat | `commander-live` (Hostinger Docker upravljač) |
| Verzija servera | komit `175f8e0ae9b5cbba06f63c5f829f5b18ff6e2ef7` |
| Zaštitni zid | `commander-live`: dozvoljeni samo portovi 22, 80 i 443 |
| Rezervne kopije VPS-a | nedeljne, uključene pri podešavanju |

Root lozinka VPS-a je nasumično generisana pri podešavanju i nikome nije
prikazana. Ako ti zatreba SSH, postavi novu lozinku ili SSH ključ u hPanel-u.
Za sve iz ovog uputstva SSH nije potreban.

## Šta gde radi

| Deo | Gde |
| --- | --- |
| Stranica igre (`index.html`, `src/`, `assets/`) | Vercel, bez promene |
| Solo igra i AI | pregledač igrača, bez promene |
| Nalozi i sačuvane partije (`/api/account`) | Vercel funkcija, bez promene |
| **Live sobe (WebSocket)** | **Hostinger VPS** |
| **Skladište soba** | **Redis na istom VPS-u** |

Link za poziv, adresa stranice i identitet mesta za stolom su isti kao pre.
Promenila se samo adresa na koju se pregledač povezuje za sobu. Ona je upisana
u `src/live-config.js`.

Na VPS-u rade tri kontejnera:

- `live`: server soba, isti kod kao `api/ws.js`, bez root prava. Koristi
  standardnu sliku `node:22-alpine` i pri prvom startu preuzima svoje fajlove
  iz ovog repozitorijuma na tačno zadatom komitu (`deploy/hostinger/bootstrap.sh`).
  Fajlovi ostaju sačuvani, pa restart ne zavisi od mreže.
- `redis`: skladište soba, nedostupno spolja. Sobe same ističu posle 24 sata;
  otvorene sobe preživljavaju restart.
- `caddy`: HTTPS. Sam izdaje i obnavlja sertifikat.

Sve se samo podiže posle restarta VPS-a.

Šta se dobilo:

- Veza više nema ograničenje trajanja. Na Vercel-u funkcija živi najviše 300
  sekundi (`vercel.json`), pa se veza posle toga morala ponovo uspostaviti.
- Sobe ne zavise od kvote spoljnog skladišta.
- Server proverava svaku vezu na 30 sekundi, pa igrač čiji je laptop zaspao
  bude označen kao odsutan umesto da ostane „povezan".

Šta je isto kao pre: partiju vodi pregledač domaćina. Ako domaćin zatvori ili
osveži karticu, partija je izgubljena.

## Šta je provereno pri puštanju

- Sa samog servera, kroz javno ime i sertifikat: zdravlje, čitanje sa stranice
  igre, soba sa dva igrača, odbijanje tuđeg sajta, odlazak igrača (8 od 8).
- Na `https://www.mtgpod.xyz` u pravom pregledaču: na početnoj strani piše
  „Live rooms online"; domaćin otvara sobu, gost ulazi preko linka za poziv,
  oba su povezana preko `wss://srv2181042.hstgr.cloud/api/ws`.
- Posle uključenja zaštitnog zida server i dalje odgovara, a HTTP se
  preusmerava na HTTPS.

Nije rađen test opterećenja, pa nema obećanja o broju igrača. U mirovanju
kontejneri troše oko 50 MB memorije od 8 GB.

## Nova verzija servera

Server treba ažurirati samo kad se menja `api/ws.js`, `server/` ili `logic.js`.
Izmene stranice (dizajn, karte, pravila u pregledaču) idu samo na Vercel, kao i
do sada, i server ih ne primećuje.

Ažuriranje je promena jedne vrednosti: `LIVE_REVISION` postaje puni SHA novog
komita sa `main`.

U hPanel-u se projekat `commander-live` vidi u Docker upravljaču VPS-a; tamo se
menja promenljiva `LIVE_REVISION` i projekat ponovo postavlja. Tačan izgled tog
ekrana nije proveravan. Isti korak kroz API jeste isproban (operacija
`vps_docker_create`; isto ime projekta zamenjuje postojeći):

```
content:      https://raw.githubusercontent.com/tuitamogamer-gpt/mtg-commander-simulator/<SHA>/deploy/hostinger/docker-compose.remote.yml
environment:  LIVE_REVISION=<SHA>
              LIVE_DOMAIN=srv2181042.hstgr.cloud
              LIVE_ALLOWED_ORIGINS=https://www.mtgpod.xyz,https://mtgpod.xyz
```

Docker upravljač samo preuzima slike i ne gradi ih, zato se koristi
`docker-compose.remote.yml`, a ne `docker-compose.yml`. Sadržaj fajla treba
dati kao adresu, kao gore: zahtev sa celim fajlom u telu odbija Hostinger-ov
zaštitni sloj.

Šta igrači vide tokom ažuriranja (izmereno u probi): veza se zatvori sa porukom
da se servis restartuje, stranica se sama ponovo poveže posle oko 1,5 sekunde,
a soba je pauzirana jer su sva mesta zabeležena kao odsutna. Domaćin nastavlja
partiju kad se svi vrate. Prvi start nove verzije traje manje od minuta
(preuzimanje fajlova i zavisnosti).

### Provera posle ažuriranja

Projekat `commander-live-check` je jednokratna provera: pokrene se, odigra sobu
sa dva igrača kroz javno ime servera i stane. Zato u Docker upravljaču stoji
kao zaustavljen; to je očekivano. Posle ažuriranja ga pusti ponovo sa novim
SHA:

```
content:      https://raw.githubusercontent.com/tuitamogamer-gpt/mtg-commander-simulator/<SHA>/deploy/hostinger/docker-compose.check.yml
environment:  LIVE_REVISION=<SHA>
              LIVE_DOMAIN=srv2181042.hstgr.cloud
              LIVE_PAGE_ORIGIN=https://www.mtgpod.xyz
```

U dnevniku projekta treba da stoji `All 8 checks passed`. Ako kontejner završi
sa kodom 1, dnevnik kaže koja provera je pala.

Ista provera sa bilo kog računara, iz kopije repozitorijuma:

```sh
npm ci
npm run live:smoke -- https://srv2181042.hstgr.cloud --origin https://www.mtgpod.xyz
```

## Prelazak na `live.mtgpod.xyz`

Trenutna adresa je Hostinger-ovo ime servera. Radi, ali je vezana za ovaj VPS.
Sopstveni poddomen omogućava da se server kasnije preseli bez izmene stranice.
DNS za `mtgpod.xyz` je kod GoDaddy-ja (`domaincontrol.com`), ne kod Hostinger-a.

1. Kod GoDaddy-ja dodaj `A` zapis: `live` → `2.24.150.29`.
2. Sačekaj da se proširi: `dig +short live.mtgpod.xyz` treba da vrati tu adresu.
3. Ponovo postavi projekat `commander-live` sa oba imena, da stara adresa radi
   dok se stranica ne prebaci (ovakav zapis sa dva imena je proveren kao
   ispravan za Caddy, ali nije pušten na serveru):
   `LIVE_DOMAIN=live.mtgpod.xyz, srv2181042.hstgr.cloud`
4. Proveri `https://live.mtgpod.xyz/api/ws`.
5. Promeni adresu u stranici i pošalji na `main`:
   ```sh
   COMMANDER_LIVE_ORIGIN=https://live.mtgpod.xyz node scripts/build-live-config.mjs
   git commit -am "Commander Live rooms are served from live.mtgpod.xyz" && git push
   ```
6. Posle dan-dva (dok istekne najstarija soba) vrati `LIVE_DOMAIN` samo na novo
   ime.

## Vraćanje na staro

Stranica se vraća na sopstvenu adresu (`/api/ws` na Vercel-u) na jedan od dva
načina:

- vrati komit koji je upisao adresu u `src/live-config.js`, ili
- na Vercel-u postavi `COMMANDER_LIVE_ORIGIN` na praznu vrednost i pokreni novi
  deploy.

Pažnja: 21. 11. 2026. Live na Vercel-u nije radio (skladište soba je vraćalo
grešku), pa vraćanje samo po sebi ne vraća multiplejer. Sobe otvorene na VPS-u
ne prelaze nazad.

## Kad nešto ne radi

| Pojava | Prvo proveri |
| --- | --- |
| Na sajtu piše da Live nije dostupan | `https://srv2181042.hstgr.cloud/api/ws`; zatim stanje projekta u Docker upravljaču |
| `live` se stalno restartuje | dnevnik projekta: neispravna adresa u `LIVE_ALLOWED_ORIGINS`, pogrešan `LIVE_REVISION`, ili GitHub nije bio dostupan pri prvom startu nove verzije |
| Projekat stane na „No such image" | postavljen je `docker-compose.yml` umesto `docker-compose.remote.yml` |
| Zahtev ka API-ju vraća 403 | sadržaj fajla je poslat u telu zahteva; pošalji adresu fajla |
| Zdravlje radi, a soba ne može da se otvori sa sajta | adresa stranice nije u `LIVE_ALLOWED_ORIGINS` |
| Sertifikat se ne izdaje posle promene imena | DNS zapis još ne pokazuje na VPS, ili port 80/443 nije dozvoljen u zaštitnom zidu |
| Novi igrači dobijaju odbijanje, postojeći igraju | dostignut `LIVE_MAX_CONNECTIONS` (400); dodaj veću vrednost u promenljive projekta |
| Soba „ne postoji ili je istekla" | prošla su 24 sata bez izmena, ili je projekat obrisan zajedno sa volumenima |
| Provera sa servera javlja `ECONNREFUSED 127.0.1.1` | pušten je stari `docker-compose.check.yml`; koristi onaj sa `main` |

Nadzor: bilo koji servis za proveru dostupnosti može da gađa adresu za proveru
zdravlja i traži HTTP 200. Odgovor je 200 samo kad server dohvata svoje
skladište. Nadzor trenutno nije podešen.

Rezervne kopije soba nisu potrebne: sobe su privremene. Na ovom serveru nema
naloga ni sačuvanih partija. Dnevnici se sami rotiraju (10 MB × 5 po servisu).

Brisanje projekta `commander-live` u Docker upravljaču briše i njegove
volumene, dakle otvorene sobe i sertifikat. Zaustavljanje ih čuva.

## Drugi način: sa SSH pristupom

Na serveru na kom imaš SSH i želiš da gradiš sliku iz kopije repozitorijuma
(na primer drugi VPS, ili isti posle postavljanja root lozinke):

```sh
git clone https://github.com/tuitamogamer-gpt/mtg-commander-simulator.git /opt/commander
cd /opt/commander/deploy/hostinger
cp env.example .env && chmod 600 .env && nano .env
docker compose up -d --build
```

Ažuriranje je tada `sh /opt/commander/deploy/hostinger/update.sh`. Ne pokreći
oba načina na istom serveru: oba traže portove 80 i 443.

## Šta ovo ne rešava

- **Nalozi.** `/api/account` je ostao na Vercel-u i zavisi od svog skladišta,
  koje je 21. 11. 2026. vraćalo grešku (HTTP 500). Prijava, sačuvane Solo
  partije i biblioteka špilova vezana za nalog nisu proradili ovom selidbom.
  Nalozi čuvaju trajne podatke igrača, pa njihova selidba traži prenos podataka
  i rezervne kopije; to je poseban posao.
- **Gubitak partije kad domaćin zatvori karticu.** Server čuva sobu i poglede
  igrača, ne celu partiju.
- **Zaštita od varanja.** Domaćinov pregledač vodi partiju; Live je namenjen
  stolovima kojima veruješ.
