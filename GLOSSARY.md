# Music Party

A music party game: players place songs they hear on a timeline by year. The game runs on the TV, and each player plays on a phone.

The `_PL_` line of a term gives the word of the Polish UI. A term with no `_PL_` line is not shown in the UI. [docs/code-names.md](docs/code-names.md) lists the old code words and the new word for each.

## Language

### Game

**Lobby**:
The time before a game starts. Players join, and the **Host** picks the **Collections** and sets the **Target**.
_PL_: lobby

**Intro**:
The scenes that the **TV** plays once at the start, to explain the game. The phase is still the **Lobby**, so guests can join. The game starts when the Intro ends or when the **Host** skips it. The **Host** can also stop it and go back to the **Lobby**. The **Phone host** can do both in the **Intro window** on the **Phone**.
_PL_: animacja

**Intro window**:
The window that opens on the **Phone host**'s **Phone** during an **Intro**. It can start the game or go back to the **Lobby**, and it shows why a start was refused.

**End game**:
The **Host** ends the game, on the **TV** or as the **Phone host**, and everyone goes back to the **Lobby** with the same **Players**, **Target** and **Collections**. The **Cards** and **Tokens** of the game are lost.
_Avoid_: restart, play again
_PL_: zakończ grę

### Songs and cards

**Collection**:
A named set of **Songs** that the host can pick for a game. A **Song** can be in more than one collection.
_Avoid_: edition, deck, playlist
_PL_: kolekcja

**Song**:
An entry of a **Collection**: one recording with its title, artist and year. The host can switch it off or edit it.
_Avoid_: track
_PL_: piosenka

**Switched-off song**:
A **Song** that the host switched off. It is in no **Deck** of a later game until the host switches it on again.
_Avoid_: disabled song
_PL_: wyłączona piosenka

**Play history**:
The last game of each **Song** whose **Card** left the **Deck**. A **Song** from a recent game has a lower chance to come early in the next **Deck**.

**Song list**:
The host's list of all **Songs** of the picked **Collections**, where the host can search, play, edit and switch off **Songs**.
_PL_: lista piosenek

**Song start**:
The second of the recording at which the **Song** of a **Turn** starts to play.
_PL_: start piosenki

**Card**:
An entry of a **Deck**: a copy of a **Song** for one game. A card leaves the **Deck** when it is drawn, and goes into a **Turn**. Then it lands on a **Timeline** or becomes a **Dropped card**. An edit of its **Song** does not change a card that already landed or dropped. When an **Undo** puts that card back into the **Turn** or the **Deck**, it has the edited data.
_Avoid_: song (for the game piece), track
_PL_: karta

**Deck**:
The shuffled pile of **Cards** that a game draws from. The game builds it at the start from the **Collections** the host picked.
_Avoid_: draw pile, pile
_PL_: talia

**Dropped card**:
A **Card** that left the game without landing on a **Timeline**.
_Avoid_: discard pile, discarded card, lost card
_PL_: karta odpada

**Timeline**:
A player's face-up **Cards**, in order of year.
_PL_: oś czasu

**Starting card**:
The one **Card** that a **Player** gets on their **Timeline** at the start of the game, or when they join a running game.
_PL_: karta na start

### Years

**Year check**:
The host's check of the **Collection year** of **Songs**. It looks up the **Original year** in MusicBrainz. With an API key it also asks AI, at the same time. One of them is enough to confirm the **Collection year**. It saves a **Year status** for each checked **Song** in the CSV.
_PL_: sprawdzanie lat

**Year provider**:
A service that a **Year check** asks for the **Original year**: MusicBrainz or AI.
_PL_: provider

**Collection year**:
The year of a **Song** in the collection files (the CSV). A **Song** has one: the year with the strongest **Year status**, then the earliest year in all files. A `to-confirm` row with `pending` is weaker than one without it. The **Deck** uses it, except for an **Unsure year**.
_PL_: rok z CSV

**Original year**:
The year of the first release of a **Song**. A **Year check** asks MusicBrainz and AI for it. When both give the same year, it becomes the **Collection year**. A **Year check** never changes the year of a **Card**.
_PL_: rok z MusicBrainz

**Proposed year**:
The **Original year** that a **Year check** saves for a **Song** when it differs from the **Collection year** (the `proposed_musicbrainz` column of the CSV). The word `pending` in that column is not a year: MusicBrainz did not answer yet. The host can choose a Proposed year. The year of an **AI answer** is a Proposed year too. A game uses it for a **Song** with an **Unsure year**: the one of MusicBrainz, then the one of AI.

**AI answer**:
What AI says about the **Original year** of a **Song** in a **Year check**: a year or `unknown` (the `proposed_ai` column of the CSV). An empty cell means that AI was not asked.

**Unsure year**:
The year of a **Song** with the **Year status** `to-confirm`: MusicBrainz gave another year, no match or no answer yet, and AI did not settle it. The Song list warns until the host chooses a year.
_PL_: niepewny rok

**Year status**:
The word in the `status` column of the CSV. It says who settled the **Collection year** of a **Song**. `confirmed`: the host chose it. `auto-confirmed`: the **Year check** confirmed it. `to-confirm`: the host must decide. An empty or unknown value means "not checked".

**Finished result**:
The result of a **Year check** that waits for no answer of MusicBrainz: the **Year status** `auto-confirmed`, or `to-confirm` without `pending` (also no match). A new **Year check** replaces it only with another finished result.
_PL_: pełny wynik

**Confirmed year**:
A **Collection year** that the host chose (`confirmed`) or that the **Year check** confirmed (`auto-confirmed`). The **Year status** says it. A **Year check** does not check it again by itself.
_PL_: rok potwierdzony

### Players

**Player**:
A person who plays in a game. A player plays on a phone, or is a **Phoneless player**. A player who joins during a running game is a normal player who gets a **Turn skip** until the next **Round**.
_Avoid_: seat, late player, pending player
_PL_: gracz

**Host**:
The person who runs the game on the **TV** and acts for every **Phoneless player**.
_PL_: host

**Phone host**:
A **Player** whom the **Host** chooses in the Settings to act as the **Host** from their **Phone**. The phone host uses the **Host sheet** for it, and gives the **Verdict** on the phone, also in their own **Turn**. There is at most one.
_Avoid_: admin
_PL_: host na telefonie

**Host sheet**:
The panel that the "Host" button opens on the **Phone host**'s **Phone**. What it has depends on the phase. **Lobby**: the **Collections**, the **Target**, the **Speaker**, the two volumes, the Players and Settings windows, and the start of the game. Game: the Speaker, the volumes and the two windows, and **Next**, **Pause**, **Undo** and **Omit song**. **End game** is in the Settings window then. Results: **Undo** and **End game**.
_PL_: arkusz hosta

**Active player**:
The **Player** whose **Turn** it is.
_PL_: teraz gra

**Removed player**:
A **Player** that the host took out of the game. A removed player has no more **Turns** and is not in the **Ranking**.
_Avoid_: player who left, kicked player
_PL_: usunięty gracz

**Phoneless player**:
A **Player** without a phone, added by the host. The host acts for this player on the **TV**.
_Avoid_: player without a phone, host-added player
_PL_: gracz bez telefonu

**Away player**:
A **Player** whose **Phone** has not shown the game for a minute: the screen is locked, the page is closed or the network is gone. The **TV** marks the player. A **Phoneless player** is never away.
_Avoid_: offline player, disconnected player
_PL_: nie odpowiada

**Join link**:
The QR code and the address that a guest opens on a **Phone** to join the game.
_PL_: link do dołączenia

**Player key**:
The secret that a **Phone** keeps, so that it gets the same **Player** back after a reload.
_Avoid_: seat token, seat

### Screens and music

**TV**:
The big screen of the game. The **Host** runs the game on it, and everyone watches it.
_Avoid_: host screen, admin
_PL_: telewizor

**Phone**:
The screen of one **Player**.
_PL_: telefon

**Music source**:
One place a **Song** can play from: a **Song file** or a **Music service**. The app tries the Music sources of a **Song** in a fixed order and plays the first one that works. It is not the source of a year.
_PL_: źródło muzyki

**Song file**:
A music file in the `MUSIC_DIR` folder of the server that the **TV** plays. The `file` column of the CSV names it.
_PL_: plik piosenki

**Speaker**:
The device of the **Music service**. A **Song file** does not play on it: it plays on the **TV**. In the code the module `createSpeaker` (`speaker.ts`) handles all music of the app, also a **Song file**.
_PL_: głośnik

**Music service**:
The service that plays the **Songs** on the **Speaker**. Today it is only Spotify. The code calls it `MusicBackend`.
_PL_: serwis muzyczny

**Quiet volume**:
The volume of the **Speaker**, or of the **TV** for a **Song file**, while the players choose, so that people can talk.
_Avoid_: guess volume
_PL_: głośność w tle

**Reveal volume**:
The volume of the **Speaker**, or of the **TV** for a **Song file**, at the **Reveal**. It is the highest volume of the game.
_PL_: głośność maksymalna

**Background music**:
Random **Songs** of the picked **Collections** that play at the **Quiet volume** when no game runs: in the **Lobby** and on the end screen. A preview of the **Song list** and the speaker test play over it.

**Music problem**:
The reason why a **Song** does not play. Only the **Host** sees it and fixes it.
_PL_: problem z muzyką

**Player tab**:
The part of the **TV** over the **Active player**'s **Timeline** that shows the player: avatar, name and status. It joins the **Timeline** in one L shape.

### Turns

**Turn**:
The part of a game in which one player places one **Card** on their own **Timeline**.
_PL_: tura

**Round**:
One **Turn** for each **Player** in the **Turn order**.
_PL_: runda

**Turn order**:
The order in which **Players** take their **Turns** in a **Round**.
_PL_: kolejność tur

**Turn skip**:
A **Round** in which a **Player** gets no **Turn**: the player joined during the round, or lost the **Tie-break**. The player still plays, for example with a **Steal** (not in a **Tie-break**).
_Avoid_: out of game, sitting out, skipped turn
_PL_: runda bez tury

**Position**:
A place on a **Timeline** where a **Card** can go: before the first card, between two cards or after the last card. Two cards of the same year have no Position between them.
_Avoid_: gap, slot, spot
_PL_: miejsce

**Selection**:
The **Position** that a player chose for the **Card** but that is not final yet. The player can still change it. When the clock runs out, the game takes the selection of the **Active player** or of the **Thief** as their choice.
_PL_: wybór

**Confirmed selection**:
The final **Position** of a player for the **Card**. The **Active player** confirms it before the **Answer step**; for a **Phoneless player** the **Host** can still change it in the answer step. A **Thief** has it when they confirm the position, or when their time runs out with a **Selection**.
_Avoid_: pick, lock-in
_PL_: zatwierdzony wybór

**Ask step**:
The step after the **Active player**'s **Selection** on a **Phone**: the phone asks if the player knows the title and the artist.
_PL_: pytanie o tytuł

**Answer step**:
The time in which the **Active player** gives an **Answer**.
_PL_: czas na odpowiedź

**Answer mode**:
The **Host**'s choice for all players: an **Answer** is typed on the **Phone** or said out loud.
_PL_: tryb odpowiedzi

**Clock**:
The time limit of one step of a **Turn**. A **Pause** freezes every clock.
_Avoid_: timer
_PL_: zegar

**Deadline**:
A time limit that a **Pause** freezes: a **Clock** or the **Steal window**. A frozen deadline keeps the time left. The resume gives it a new end.

**Answer**:
The title and the artist that the **Active player** gives for the **Card** of the **Turn**, typed or said out loud. A right answer earns a **Token**, also when the **Position** is wrong.
_Avoid_: guess
_PL_: odpowiedź

**Verdict**:
The **Host**'s decision on an **Answer** that the app did not accept: "+1 Token" or "No". The **Phone host** can give it too; the first Verdict counts, but "+1 Token" can still replace a "No" or the "no" of the **Ask step** until Next.
_PL_: ocena

**Reveal**:
The moment when the **Card** of the **Turn** is shown and the turn ends: placed, stolen or dropped.
_PL_: odsłona

**Next**:
The **Host**'s action that ends a **Reveal** and starts the next **Turn**, or ends the game.
_PL_: dalej

**Auto-advance**:
A **Clock** after the **Reveal** that does **Next** by itself. The **Host** can stop it.
_PL_: automatyczne przejście

**Skip**:
A player pays one **Token** in their own **Turn** to get the next **Card** instead of the current one. The **Song** stays switched on.
_PL_: pomiń piosenkę

**Omit song**:
The host switches the **Song** of the **Turn** off for all later games, takes back everything it gave or cost, and gives the **Active player** a new **Card**. Possible in every step of the **Turn**.
_Avoid_: skip, song skip (for the host's action)
_PL_: pomiń i wyłącz piosenkę

**Replay song**:
The **Host** plays the **Song** of the **Turn** again from its **Song start**.
_PL_: zagraj od nowa

**Pause**:
The **Host** stops the music, every **Clock** and every **Phone**, until the host resumes the game.
_PL_: pauza

**Move**:
One action of a player or of the **Host** that changes the game and that the host can take back with **Undo**.
_PL_: ruch

**Host action**:
What the **Host** can do with a button or a setting on the **TV**. The **Phone host** can send some of them too, from the **Host sheet**. Some host actions are **Moves** (Next, **Verdict**, **Omit song**). The others are not, and **Undo** cannot take them back (**Pause**, End game, a changed setting).

**Undo**:
The **Host** takes back the last **Move**. The host can do it again for earlier moves.
_Avoid_: revert
_PL_: cofnij ruch

**Refusal**:
The game's answer that a **Move** is not allowed now, with the reason (for example no **Token**, or not your **Turn**). A refused move changes nothing.

**Follow-on rule**:
A rule that runs right after a **Move**, in the same **Undo** step: an **Answer** or a "no" in the **Ask step** opens the **Steal window**. The end of the window is not one: the game checks after every change if somebody can still steal.

### Tokens

**Token**:
The currency of the game. A player earns it with a right **Answer** and spends it on a **Skip**, a **Trade** or a **Steal**.
_Avoid_: żeton (in English text), coin, seat token
_PL_: żeton

**Spend**:
A **Skip**, a **Trade** or a **Steal**: an action that a player pays for with **Tokens**. One rule says when a player may spend.

**Token cap**:
The most **Tokens** that one player can hold. A right **Answer** at the cap gives no **Token**.
_PL_: komplet żetonów

**Trade**:
A player pays three **Tokens**, and the top **Card** of the **Deck** goes into the right place on their **Timeline**, with no **Selection**. The **Active player** can trade only after the **Reveal**.
_Avoid_: exchange
_PL_: wymiana

### Steals

**Steal window**:
The time after the **Active player**'s **Confirmed selection** in which the other players may claim a **Steal**. It opens only when another player has a **Token**. After the **Confirmed selection** of the **Thief** it stays for 5 s, so that everybody sees the **Position**.
_PL_: okno kradzieży

**Thief**:
The one player who claims a **Steal** first in a **Steal window**.
_Avoid_: challenger, stealer
_PL_: złodziej

**Steal**:
A **Thief**'s try to take the **Card** of another player's **Turn**: the claim, paid with one **Token**, and a **Confirmed selection** on the **Active player**'s **Timeline**. A steal can win or fail.
_Avoid_: steal attempt
_PL_: kradzież

**Thief's place**:
The narrow mark on the TV that shows where the **Thief** wants to put the **Card**: the **Selection** of the Thief, then the **Confirmed selection**. At the **Reveal** it says if the **Steal** won.
_PL_: miejsce złodzieja

**Stolen card**:
A **Card** that a winning **Steal** puts on the **Thief**'s **Timeline**.
_PL_: ukradziona karta

**Pass**:
A player's final choice to make no **Steal** in this **Steal window**. A player with no **Token** counts as passed. In a **Tie-break** a player who is not a tied leader does too.
_PL_: nie kradnę

### Game end

**Target**:
The number of **Cards** on a **Timeline** that ends the game at the end of a **Round**.
_PL_: cel

**Last round**:
The **Round** that is played after a player reaches the **Target**.
_PL_: ostatnia runda

**Tie-break**:
Extra **Rounds** at the end of the game. Only the tied leaders take turns in them, and the others get a **Turn skip**.
_Avoid_: overtime
_PL_: dogrywka

**Ranking**:
The order of **Players** at the end of the game: most **Cards**, then most **Tokens**. Players who are equal on both share a place.
_PL_: ranking

**Podium**:
The first three places of the **Ranking**. During the game the TV shows it over the player list, after the first point (a **Card** or a **Token** over the start).
_PL_: podium
