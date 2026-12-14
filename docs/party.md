# How to start a party

A short guide for the host. The laptop shows the game on the TV. Guests play on their phones. The music plays from Spotify on a speaker (for example Sonos).

## Before the party (once)

1. Deploy the app. The container needs these variables (full table: [README](../README.md#environment)):
   - `MUSIC_PARTY_PUBLIC_URL` - the address phones open, for example `https://music-party.example.com`. It goes into the QR code and into the Spotify login.
   - `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` - from your Spotify app (developer.spotify.com/dashboard, Web API).
   - `MUSICBRAINZ_CONTACT` - an e-mail or a project URL. MusicBrainz asks for one when we check the years.
2. Mount the song lists. The folder with the CSV files of the Polish editions (`aaae0001-*.csv` ...) goes read-only to `/decks` (`DECKS_DIR=/decks`). `docker-compose.yml` does it for `/path/to/decks`. A missing folder does not stop the app, but then no deck can be picked.
3. In the Spotify app, add the redirect URI `${MUSIC_PARTY_PUBLIC_URL}/api/spotify/callback`. It must match exactly.
4. You need a Spotify Premium account. The app cannot control the speaker without it.
5. Optional: open "Ustawienia" in the lobby and press "Sprawdź lata w MusicBrainz". It looks up the original year of each song without a printed year. It takes a while (about one song per second) and keeps its progress, so do it days before the party. Songs marked "niepewne" are on the "Niepewne" tab of the song list ("Pokaż na liście piosenek" in the settings).

## On the night

1. Open the host screen on the laptop: `http://127.0.0.1:3007/admin` (or `<MUSIC_PARTY_PUBLIC_URL>/admin`). It has no password, so anyone on the home network can open it. Put the laptop on the TV (HDMI or AirPlay) and make the page full screen ("Pełny ekran" in the header; "Zasady" shows the rules).
2. In "Wybierz piosenki" press "Połącz" in the red alert and log in. The panel then shows "Spotify".
3. Open the Spotify app on a phone, or on the Sonos, and start any song for a moment. The speaker shows up in Spotify Connect only when an app is active on it.
4. Switch back to the host page. The list of speakers refreshes when the page gets focus. Pick the speaker in the list under "Wybierz piosenki" and press the speaker icon to hear a test sound.
5. Pick the decks: tap a tile ("Oryginalne · rok z karty" and "Pozostałe · rok ze Spotify"; each tile shows how many songs are on). In "Ustawienia" (next to "Start gry") set the target ("Cel: liczba kart", 5 to 15 cards; "Gramy do N kart" under Start shows it), the volumes ("Głośność maksymalna", "Głośność, gdy ktoś zgaduje"), "Gracze" (the players window), the times ("Czasy") and the default answer mode ("Tytuł na telefonie"). "Gotowe" closes the window.
6. Players scan the QR code on the TV (or open the address under it) and type a name. They appear in "Przy stole" with a phone icon. A guest without a phone: type the name in "Dodaj gracza bez telefonu" and press Enter. On their turn you play for them in 4 steps on the TV (see "A turn without phones" below).
7. "Start gry" stays grey until everything is ready. Under it the TV says "Brakuje: ..." (Spotify, a speaker, a deck, players). Press "Start gry". The TV first plays a short animated intro (6 scenes in a loop: the song, the timeline, title and artist, steal, trade, win). "Zaczynamy" or "Pomiń" ends it and the game starts. Nothing plays and no clock runs until then. With "reduce motion" set on the TV, the scenes stand still and you switch them by the steps at the top.

Guests can also play full screen: the join screen offers "Graj na pełnym ekranie" (it can be closed), and the header has a full screen button. Where the browser cannot do it (iPhone Safari) there is no button.

You can play from your own phone like any guest. Typed answers are on phones only, never on the TV.

## During the game

Host buttons are at the bottom of the TV screen. On the left is the music bar: a record that turns while the music plays, "Gra teraz" (or "Pauza") and a status ("tura: Kasia · 0:42", or "odsłona · 1:05" at the reveal; the TV counts the time itself, so a reload of the TV starts it from 0:00 again), then the volume, "Pauza" / "Wznów", "+15 s", "Pomiń piosenkę" and "Powtórz turę" (the round arrow). On the right are "Cofnij ruch", "Ustawienia" and "Następny".

| Button | What it does |
| --- | --- |
| Show of the reveal | Before the turn summary the TV plays a full-screen show: the card flips, then a neon sign tells the room what happened. A hit: rays and the teal sign TRAFIONE! above the card. A miss: a red flash and the red sign PUDŁO across the card (its last letter falls and hangs). A steal: PUDŁO, then the lime sign KRADZIEŻ! under the card, then the card flies to the thief with his name, the tilted "KRADNIE!" tube and a "+1 karta" badge. It takes about 4 s (hit), 5.5 s (miss) or 7 s (steal). "Dalej" skips it. A turn that ran out of time or that you ended has no show. It plays once per turn: after a reload of the TV the summary shows at once. With reduced motion in the system the show stands still: the card is turned, the signs are lit, there are no rays and no flying card, and it closes by itself after 4 s. The summary then shows "+1" and the count going up in the player list, and the steal panel shows the lit "KRADNIE!" tube. |
| "Następny po odsłonie" | After the reveal, goes to the next player. On the last turn of the last round it says "Pokaż wyniki". After the reveal the button fills and shows "za N s" ("Następny gracz po odsłonie", 20 s): then the next turn starts by itself, as if you pressed it (on the last turn the results show). While an answer waits for your verdict ("+1 żeton" / "Nie") the button says "czeka na decyzję" and the countdown starts after the verdict. The pause button next to it ("Wstrzymaj automatyczne przejście") stops the countdown for this reveal; press "Następny" yourself then. "Pauza" freezes the countdown, and "Cofnij ruch" on an automatic "Następny" brings the reveal back with a full countdown. |
| "Cofnij ruch" | Takes back the last move (lock-in, reveal, skip, "Pomiń piosenkę", "Powtórz turę", trade, steal, answer check, "Następny"). It asks first and names the move. It can be pressed again for earlier moves. Not available while paused. |
| "Powtórz turę" (round arrow) | While the player guesses: the player gets a new song, free. The old song is not disabled and can come back in a later deck. "Cofnij ruch" brings the old song back. |
| "+15 s" | Jumps 15 seconds forward in the song that plays (not while paused). |
| "Ciszej" / "Głośniej" | Lowers or raises the volume that plays now by 10 points (0-100): the guess volume until the reveal (also in the steal window), the maximum volume at the reveal. The value shows between the buttons. |
| "Pełny ekran" | Button in the TV header: the page goes full screen. It shows only where the browser can do it. |
| "Pauza" / "Wznów" | Stops the music and the phones. "Wznów" starts the turn again. |
| "Pomiń piosenkę" | While the player guesses: the song is wrong (a wrong year, it does not play). It is disabled for good and the player gets a new card, free. It stays out of every deck, also in later games. "Cofnij ruch" brings it back. The player's own "Pomiń · 1 żeton" does not disable the song. |
| Info icon in the header | Opens "Zasady gry" on the TV: the rules, with the times of your settings. "Pokaż animację" plays the intro again, "Wróć do gry" closes the rules. The game keeps running under the rules, so use "Pauza" first when you want to explain. Guests have the same info icon on their phones (back arrow to return). |
| "Gracze" (in "Ustawienia") | The players window: remove a player ("Usuń") or add a player without a phone. Open "Ustawienia", then "Gracze". |
| "+1 żeton" / "Nie" | On the reveal, for an answer the app did not accept (said out loud, empty, wrong or no time left): "+1 żeton" gives the token (not above 5), "Nie" gives none. A typed answer with the right title and artist gives the token by itself, with no buttons. You decide once; "Cofnij ruch" opens the verdict again. |
| Volume in the header | The slider next to the speaker name sets the maximum volume (the reveal), as in the settings. While guessing the speaker plays "Głośność, gdy ktoś zgaduje" from the settings, so people can talk. |
| "Ustawienia" (gear icon) | The speaker, the maximum volume (the same as the header slider) and the volume while guessing, the second a song starts at ("Piosenka gra od", 0-90 s, default 30 s: many songs have a slow intro), the default answer mode, "Gracze" (opens the players window, with the number at the table), the times ("Czasy"), "Zagraj od nowa" (the song again from that second, also on a new speaker) and "Zakończ grę" (asks first, then back to the lobby with the same players; the score is lost) and "Lista piosenek". |

"Lista piosenek" (in "Ustawienia", in the lobby and in the game) shows all songs of the picked decks. You can search by title, artist or year, pick one deck or all decks, and show all, only the on, only the off or only the "Niepewne" songs (with their number). Each row has the year, where it comes from ("Rok z": karta, Spotify, MusicBrainz, ręcznie, or "niepewny"), a preview button and an on/off switch. A switch applies at once and is kept for good, in every later game. In a running game the song leaves the cards still to come, but the song that plays now stays until the turn ends (use "Pomiń piosenkę" for it). A song you switch on in a game comes back from the next game. The preview plays the song on the speaker, so it works only in the lobby. "Wróć" goes back to the window that opened the list.

The band "Lata z MusicBrainz" on the list checks the years. "Sprawdź niesprawdzone" checks every song that has no result yet. "Sprawdź" in a row checks that song only; "Ponów" checks a song again (it has a result already). The band shows the song in progress and "Zatrzymaj" ends the check after it. Songs with a printed year (karta) and songs you fixed by hand are never checked. The numbers count only songs without a printed year, in all editions, like the progress in the settings.

**Fix a song.** The pencil on a row, or the orange "niepewny" chip, opens "Edytuj piosenkę". You can change the title, the artist and the year (1900-2100). The edits are saved for good and used in the next game; in a running game they also apply to the song in play and the cards still to come. A card that is already on a timeline keeps its old text and year, and "Cofnij ruch" brings back a card with the old text. The CSV files do not change. The pill next to "Rok" says where the year stands: "MusicBrainz", "potwierdzone" (you confirmed it or changed it by hand) or "konflikt" (the CSV and MusicBrainz disagree). In a conflict, "Zapisz" first stops you: pick the MusicBrainz year with its button, or tick "Potwierdź dane" to keep your year. "Odsłuchaj" plays the song and "Zatrzymaj odsłuch" stops it (not in a running game).

While the active player taps a gap on the phone, the TV already shows the "?" card there (dashed). It is final after "Zatwierdź".

The settings keep their values between games. "Czasy" has 6 clocks in seconds (5 to 180): "Wybór luki" (60), "Tytuł · na głos" (10), "Tytuł · wpisywanie" (20), "Okno kradzieży" (10), "Złodziej na wybór luki" (10) and "Następny gracz po odsłonie" (20). A time changed during a game applies from the next turn; a clock that already runs keeps its time. Each clock runs when its step comes (only one of the two title clocks runs in a turn).

"Wybór luki": the active player has this time to pick a gap. The TV shows a yellow ring with the seconds and three progress pills ("Luka", "Tytuł i wykonawca", "Zatwierdzenie"), the phone a small ring with the seconds (yellow for the gap, blue for the title). When the time runs out, the card drops and nobody gets a token; press "Następny" as after a wrong gap. A new song ("Pomiń", "Powtórz turę", "Pomiń piosenkę") starts the clock again. "Pauza" stops the clock, and "Cofnij ruch" gives the player the full time again. "Tytuł": a tap on a gap opens a full-screen sheet on the phone ("Twój typ", the neighbour cards, the "?" card) with the title and artist fields and "Zatwierdź". The TV shows "Wpisuje tytuł…" with a blue ring; the steal window opens only after the lock-in. The sheet has no switch: the setting "Tytuł na telefonie" decides for all players. The clock is "Tytuł · na głos" (10 s by default) or "Tytuł · wpisywanie" (20 s) by that setting. With "Na głos" the phone shows a microphone and the same clock: the player says the title and artist loud, and you decide on the TV. The player locks in with or without an answer. "Zmień miejsce" closes the sheet; the title clock keeps running, and a tap on another gap changes the place without more time. When the time runs out the gap is locked with no answer and the steal window opens. A lock-in with an answer that arrives after the deadline is refused. "Pomiń piosenkę" and "Powtórz turę" also work in this step (the clock goes back to "Wybór luki"). A trade by the active player in this step also sends them back to "Wybór luki". "Cofnij ruch" on a lock-in brings the sheet back with the full time. "Okno kradzieży" is how long the other players can steal after the lock-in. During it a player with a token presses "Kradnę!". That stops the steal clock for everyone: the TV says "Czas stoi…", shows a blinking chip "zegar kradzieży stoi · zostało N s" and a lime ring for "Złodziej na wybór luki"; the thief's row in the player list says who steals. Only the first player who pressed steals in this window; the buttons of the others are off. The thief picks a gap on the phone in time ("Tak" sends it). The token is paid at "Kradnę!" and stays paid. When the thief does not pick in time, the token is lost and the thief has no pick. In both cases the steal clock runs on with the time it had left. "Pauza" stops both clocks; "Cofnij ruch" takes back "Kradnę!", the pick or the timeout (the thief clock then has its full time again).

A guest who joins during the game gets 1 card and 2 tokens and plays from the next round. The game ends when a player has the target number of cards at the end of a round, or when the deck is empty.

Tie-break ("Dogrywka"): when the round ends with the target reached and two or more leaders have the same cards and the same tokens, only those leaders play one more turn each. The TV shows "Dogrywka" with their names. The extra rounds repeat until one of them leads. If the deck runs out first, they share 1st place. Ties below 1st place keep the shared place, with no extra turns.

The end screen on the TV shows the winner on a gold card ("Złota płyta": a record that slides out of its sleeve and spins, the name as a neon sign, "wygrywa · cards · hits · steals"). Rows 2 and 3 of the ranking get a small card each; the record colour follows the real place, so a shared 1st place gives gold, gold, bronze (with 2 players there is one small card). On the right, "Lista przebojów" lists every player: place, avatar, one bar per card in the colour of its year, the number of cards and "traf. · kradz. · żet." The list scrolls with many players. The header keeps "Ostatnia piosenka: …".

On the phone the end screen shows the player's own record in a neon card with a tag by the real place: "Złota płyta" (1st, also a shared 1st place; "Wygrywasz!"), "Srebrna płyta" (2nd), "Brązowa płyta" (3rd) or "Twoja płyta" (a dim record, the rest; "Twój wynik"). 2nd and 3rd say "jesteś w top 3". Below it come the player's tokens and cards (the card bulbs light one by one) and "Lista przebojów" with every player: place, avatar, name and "N karta / karty / kart". The list scrolls. Notes and tiny discs float up: 18 for 1st, 11 for 2nd, 6 for 3rd, none below. With reduced motion everything is lit and still.

"Zagraj jeszcze raz" on the end screen goes back to the settings with the same players.

## When something goes wrong

- **The speaker is not in the list.** Open the Spotify app on a phone or on the speaker, play a song, then switch back to the host page. The list refreshes when the page gets focus.
- **"Nie widzę tego głośnika".** The speaker is off or Spotify lost it. Switch it on, open Spotify on it, press "Spróbuj ponownie".
- **"Spróbuj ponownie" on the TV during a turn.** Spotify did not start the song. The turn waits. Fix the speaker (see above) and press the button. The game is not lost.
- **"Logowanie do Spotify wygasło".** Press "Zaloguj się ponownie".
- **"Sterowanie odtwarzaniem wymaga konta Spotify Premium".** Log in with a Premium account.
- **A phone lost Wi-Fi.** Nothing to do. The phone keeps its seat, cards and tokens and catches up when the network is back. If the page is closed, open the join address again in the same browser: the seat comes back by itself.
- **A phone lost its seat** (other browser, cleared data). It cannot take the old name ("To imię jest już zajęte"). Remove the old player in "Gracze", then let the guest join again. It becomes a late player.
- **A year looks wrong.** Many editions carry the year of a remaster. Run the MusicBrainz check before the party and fix the "niepewne" years. During a game, use "Cofnij ruch" if a turn went the wrong way because of a bad year.
- **A song cannot be played.** The game swaps it for the next card by itself. If the deck has no cards left, the TV shows the problem.
- **The server restarted.** The game stays as it was. Every screen reconnects by itself.

## A turn without phones

When the active player has no phone ("bez telefonu" in the players window), the TV shows a tile "Krok N z 4" next to the player's name (with the live clock of the step), a chip "host gra za <imię>" in the header, and slots "Tutaj" between the cards. You act for the player:

1. **Miejsce.** Click a gap on the timeline, then "Zatwierdź miejsce". The gap-pick clock runs as for everyone.
2. **Tytuł.** Type the title and artist the player said and press "Dalej", or press "Na głos" (you judge after the reveal). You can still click another gap. The title clock runs as for everyone.
3. **Kradzież.** The steal window opens. Press "Kradnij za <imię>" (or "Kradnij" on the player's row) for a player without a phone, then click the gap that player chose. Players with a phone can press "Kradnę!" on their phone. "Nikt nie kradnie" (after a steal: "Odsłoń kartę") ends the window now.
4. **Sprawdzenie.** The card is revealed. When the app did not accept the answer, press "Dobrze · +1 żeton" or "Źle". A right typed answer gives the token by itself. "Następny" then starts the next player (it also starts by itself, as after any turn).

On the row of a player without a phone, "3 → karta" trades 3 tokens for a card at any time. "Cofnij ruch" takes back the last step (the answer, a steal, the reveal, the verdict, a trade). The gap pick of step 1 and 2 is not an undo step (click another gap).
