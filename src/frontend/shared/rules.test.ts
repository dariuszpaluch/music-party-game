import { DEFAULT_SETTINGS } from '../../shared/game';
import { buildIntroScenes, buildRules } from './rules';

const { times } = DEFAULT_SETTINGS;

describe('buildRules', () => {
  it.each([
    [
      'pl' as const,
      [
        'Cel gry',
        'Na start',
        'Twoja tura',
        'Pomiń piosenkę · 1 żeton',
        'Tytuł · +1 żeton',
        'Kradzież · 1 żeton',
        'Odsłona',
        'Wymiana',
      ],
    ],
    [
      'en' as const,
      [
        'Goal',
        'Start',
        'Your turn',
        'Skip the song · 1 token',
        'Title · +1 token',
        'Steal · 1 token',
        'Reveal',
        'Trade',
      ],
    ],
  ])('has the 8 rules in the order of the game, in %s', (lang, titles) => {
    expect(buildRules(lang, times, 10).map(({ title }) => title)).toEqual(titles);
  });

  it('reads the default times and the target', () => {
    const rules = buildRules('pl', times, 10);
    expect(rules[0].text).toContain('Zbierz 10 kart');
    expect(rules[2].text).toContain('60 s');
    expect(rules[4].text).toContain('20 s');
    expect(rules[6].text).toContain('po 20 s');
  });

  it('tells about the Ask step before the Answer step: TAK gives the Answer step time, NIE or no answer goes on to the steal', () => {
    const [pl, en] = [buildRules('pl', times, 10)[4].text, buildRules('en', times, 10)[4].text];
    expect(pl).toContain('„Znasz tytuł i wykonawcę?” (10 s)');
    expect(pl).toContain('NIE albo brak odpowiedzi');
    expect(en).toContain('"Do you know the title and the artist?" (10 s)');
  });

  it('tells about "Nie kradnę" and the early reveal in the steal rule', () => {
    expect(buildRules('pl', times, 10)[5].text).toContain('„Nie kradnę”');
    expect(buildRules('en', times, 10)[5].text).toContain('"I do not steal"');
  });

  it.each([
    [
      'pl' as const,
      'Gdy nikt już nie może kraść (każdy kliknął „Nie kradnę” lub nie ma żetonu, albo ktoś już kradł), odsłona przychodzi od razu. Przy graczu bez telefonu okno może trwać do końca czasu.',
    ],
    [
      'en' as const,
      'When nobody can steal any more (everyone tapped "I do not steal" or has no token, or someone already stole), the reveal comes at once. With a player without a phone at the table, the window can run its full time.',
    ],
  ])('ends the steal rule and the steal scene with the end of the window (%s)', (lang, ending) => {
    const scene = buildIntroScenes(lang, times, 10).find(({ id }) => id === 'steal')!;

    expect(buildRules(lang, times, 10)[5].text.endsWith(` ${ending}`)).toBe(true);
    expect(scene.text.endsWith(` ${ending}`)).toBe(true);
  });

  it('says that the active player trades only after the reveal', () => {
    expect(buildRules('pl', times, 10)[7].text).toBe(
      '3 żetony możesz wymienić na kartę. W swojej turze dopiero po odsłonie.',
    );
    expect(buildRules('en', times, 10)[7].text).toBe(
      'You can trade 3 tokens for a card. In your own turn only after the reveal.',
    );
  });

  it('reads the times and the target from the settings', () => {
    const rules = buildRules(
      'pl',
      { selection: 45, answerVoice: 8, answerType: 15, steal: 8, thiefSelection: 12, autoAdvance: 30 },
      7,
    );
    expect(rules[0].text).toContain('Zbierz 7 kart');
    expect(rules[2].text).toContain('45 s');
    expect(rules[4].text).toContain('15 s');
    expect(rules[5].text).toContain('8 s');
    expect(rules[5].text).toContain('12 s');
    expect(rules[6].text).toContain('po 30 s');
  });

  it('is available in English with the same rules', () => {
    const en = buildRules('en', times, 10);
    expect(en).toHaveLength(8);
    expect(en[2].text).toContain('60 s');
    expect(en.map(({ icon }) => icon)).toEqual(buildRules('pl', times, 10).map(({ icon }) => icon));
  });

  it('uses the right Polish plural for the cards', () => {
    expect(buildRules('pl', times, 5)[0].text).toContain('Zbierz 5 kart');
    expect(buildRules('pl', times, 12)[0].text).toContain('Zbierz 12 kart');
  });
});

describe('buildIntroScenes', () => {
  it('has 7 scenes: start, listen, timeline, title and artist, steal, trade, win', () => {
    const scenes = buildIntroScenes('pl', times, 15);
    expect(scenes.map(({ id }) => id)).toEqual(['start', 'listen', 'timeline', 'title', 'steal', 'trade', 'win']);
    expect(scenes[1].text).toContain('60 s');
    expect(scenes[3].text).toContain('20 s');
    expect(scenes[4].text).toContain('10 s');
    expect(scenes[6].text).toContain('15 kart');
  });

  it.each([
    [
      'pl' as const,
      {
        id: 'start',
        step: 'Na start',
        title: 'Na start: 2 żetony i 1 karta',
        text: 'Każdy gracz zaczyna tak samo. Pierwsza karta leży już na Twojej osi.',
      },
    ],
    [
      'en' as const,
      {
        id: 'start',
        step: 'The start',
        title: 'You start with 2 tokens and 1 card',
        text: 'Every player starts the same. The first card is already on your timeline.',
      },
    ],
  ])('says first what every player starts with (%s)', (lang, scene) => {
    expect(buildIntroScenes(lang, times, 10)[0]).toEqual(scene);
  });

  it('names the gold record in the last scene, and the rules screen keeps its own goal text', () => {
    expect(buildIntroScenes('pl', times, 10)[6].text).toContain(
      'Kto pierwszy zbierze 10 kart na osi, zdobywa złotą płytę!',
    );
    expect(buildIntroScenes('en', times, 10)[6].text).toContain(
      'The first to collect 10 cards on the timeline wins the gold record!',
    );
    expect(buildRules('pl', times, 10)[0].text).toContain('Zbierz 10 kart na osi.');
    expect(buildRules('pl', times, 10)[0].text).not.toContain('płyt');
  });

  it('takes the colours of the rules from the tokens, not from hex values', () => {
    for (const lang of ['pl', 'en'] as const) {
      for (const { color } of buildRules(lang, times, 10)) {
        expect(color).toMatch(/^var\(--[a-z-]+\)$/);
      }
    }
  });
});
