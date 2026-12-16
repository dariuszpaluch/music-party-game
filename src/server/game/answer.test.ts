import { allowedTypos, checkAnswer } from "./answer";

type Row = { title: string; artist: string };
const WATERBOYS: Row = {
  title: "The Whole of the Moon - 2004 Remaster",
  artist: "The Waterboys",
};
const AEROSMITH: Row = {
  title: 'I Don\'t Want to Miss a Thing - From "Armageddon" Soundtrack',
  artist: "Aerosmith",
};
const KOMBI: Row = { title: "Słodkiego, miłego życia", artist: "Kombi" };
const MARYLA: Row = {
  title: "Małgośka, szkoda łez",
  artist: "Maryla Rodowicz",
};
const MADONNA: Row = {
  title: "4 Minutes (feat. Justin Timberlake and Timbaland)",
  artist: "Madonna",
};
const ICONA: Row = {
  title: "I Love It (feat. Charli XCX)",
  artist: "Icona Pop, Charli xcx",
};
const DAFT: Row = {
  title: "Get Lucky (Radio Edit) [feat. Pharrell Williams and Nile Rodgers]",
  artist: "Daft Punk, Pharrell Williams, Nile Rodgers",
};
const EARTH: Row = { title: "September", artist: "Earth, Wind & Fire" };
const QUEEN: Row = {
  title: "Princes Of The Universe - Remastered 2011",
  artist: "Queen",
};
const PERFECT: Row = { title: "Nie Płacz Ewka", artist: "Perfect" };
const DZEM: Row = { title: "Wehikuł Czasu / To byłby cud", artist: "Dżem" };
const HEPBURN: Row = {
  title: "Moon River (From Breakfast at Tiffany's) [Remastered]",
  artist: "Audrey Hepburn",
};
const GONZALEZ: Row = {
  title: 'Stay Alive - From "The Secret Life of Walter Mitty" Soundtrack',
  artist: "José González",
};
const HERO: Row = {
  title: "Hero (feat. Josey Scott)",
  artist: "Chad Kroeger, Josey Scott",
};
const PLATOON: Row = {
  title: 'Theme - From "Platoon"',
  artist: "Georges Delerue",
};
const SATISFACTION: Row = {
  title: "(I Can't Get No) Satisfaction",
  artist: "The Rolling Stones",
};
const ADAMS: Row = {
  title: "(Everything I Do) I Do It For You",
  artist: "Bryan Adams",
};
const DOCK: Row = {
  title: "(Sittin' On) the Dock of the Bay",
  artist: "Otis Redding",
};
const DIED: Row = {
  title: "(I Just) Died In Your Arms",
  artist: "Cutting Crew",
};

describe("checkAnswer", () => {
  it.each<[string, Row, string]>([
    ["the part after the bracket", SATISFACTION, "Satisfaction"],
    ["the whole title", SATISFACTION, "I can't get no satisfaction"],
    [
      "the whole title with brackets",
      SATISFACTION,
      "(I Can't Get No) Satisfaction",
    ],
    ["the whole title", ADAMS, "Everything I do I do it for you"],
    ["the part after the bracket", ADAMS, "I do it for you"],
    ["the whole title", DOCK, "Sittin on the dock of the bay"],
    ["the part after the bracket", DOCK, "the dock of the bay"],
    ["the whole title", DIED, "I just died in your arms"],
    ["the part after the bracket", DIED, "Died in your arms"],
  ])("leading bracket in the title: %s of %s", (_name, card, title) => {
    expect(checkAnswer({ title, artist: card.artist }, card).titleOk).toBe(
      true,
    );
  });
});

describe("checkAnswer", () => {
  it.each<[string, Row, Row, boolean]>([
    [
      'remaster cut, "The" dropped, case',
      WATERBOYS,
      { title: "WHOLE OF THE MOON", artist: "waterboys" },
      true,
    ],
    [
      "soundtrack suffix and apostrophe",
      AEROSMITH,
      { title: "i dont want to miss a thing", artist: "AEROSMITH" },
      true,
    ],
    [
      "Polish letters typed without accents",
      KOMBI,
      { title: "slodkiego milego zycia", artist: "kombi" },
      true,
    ],
    [
      "ł folded",
      MARYLA,
      { title: "malgoska szkoda lez", artist: "maryla rodowicz" },
      true,
    ],
    [
      "feat. in the title",
      MADONNA,
      { title: "4 minutes", artist: "madonna" },
      true,
    ],
    [
      "second of several artists",
      ICONA,
      { title: "I love it", artist: "Charli XCX" },
      true,
    ],
    [
      "one of three artists",
      DAFT,
      { title: "get lucky", artist: "pharrell williams" },
      true,
    ],
    [
      'typed "and" for "&"',
      EARTH,
      { title: "September", artist: "Earth, Wind and Fire" },
      true,
    ],
    [
      'one member of a band with "&"',
      EARTH,
      { title: "september", artist: "earth" },
      true,
    ],
    [
      "a typo in a long title",
      QUEEN,
      { title: "Prinses of the universe", artist: "queen" },
      true,
    ],
    [
      "a typo in a short title",
      PERFECT,
      { title: "nie placz ewke", artist: "perfekt" },
      true,
    ],
    [
      'one half of a "A / B" title',
      DZEM,
      { title: "Wehikul czasu", artist: "dzem" },
      true,
    ],
    [
      "brackets and remaster",
      HEPBURN,
      { title: "moon river", artist: "audrey hepburn" },
      true,
    ],
    [
      "accents in the artist",
      GONZALEZ,
      { title: "stay alive", artist: "jose gonzalez" },
      true,
    ],
    [
      "typed feat. in the artist",
      HERO,
      { title: "hero", artist: "Chad Kroeger feat. Josey Scott" },
      true,
    ],
    [
      "a very short title",
      PLATOON,
      { title: "theme", artist: "georges delerue" },
      true,
    ],
  ])("%s", (_name, card, typed, correct) => {
    expect(checkAnswer(typed, card)).toEqual({
      titleOk: true,
      artistOk: true,
      correct,
    });
  });

  it("is not correct with a wrong artist", () => {
    expect(
      checkAnswer(
        { title: "I don't want to miss a thing", artist: "Bon Jovi" },
        AEROSMITH,
      ),
    ).toEqual({
      titleOk: true,
      artistOk: false,
      correct: false,
    });
  });

  it("is not correct with a wrong title", () => {
    expect(
      checkAnswer({ title: "Dream On", artist: "Aerosmith" }, AEROSMITH),
    ).toEqual({
      titleOk: false,
      artistOk: true,
      correct: false,
    });
  });

  it("needs both fields: an empty one is never correct", () => {
    expect(
      checkAnswer({ title: "", artist: "Aerosmith" }, AEROSMITH).correct,
    ).toBe(false);
    expect(
      checkAnswer({ title: "Dream On", artist: "  " }, AEROSMITH).correct,
    ).toBe(false);
    expect(checkAnswer({ title: "", artist: "" }, AEROSMITH)).toEqual({
      titleOk: false,
      artistOk: false,
      correct: false,
    });
  });

  it("does not accept a typo that is too big for the length", () => {
    expect(
      checkAnswer({ title: "Princes of the", artist: "Queen" }, QUEEN).titleOk,
    ).toBe(false);
    expect(
      checkAnswer({ title: "Kombi", artist: "Kombi" }, KOMBI).titleOk,
    ).toBe(false);
  });

  it("allows no typo in a title of fewer than 4 characters", () => {
    const short: Row = { title: "Ona", artist: "Kombi" };
    expect(checkAnswer({ title: "ono", artist: "kombi" }, short).titleOk).toBe(
      false,
    );
    expect(checkAnswer({ title: "ONA", artist: "kombi" }, short).titleOk).toBe(
      true,
    );
  });
});

describe("allowedTypos", () => {
  it.each([
    [0, 0],
    [3, 0],
    [4, 1],
    [7, 1],
    [8, 2],
    [23, 5],
  ])("a target of %i characters allows %i errors", (length, errors) => {
    expect(allowedTypos(length)).toBe(errors);
  });
});
