# HARPOON (ZIPKIN)

Free diving in the Aegean, summer 1964. You do not hunt: your line harpoon only takes what the sea has lost. Go deep,
watch your breath and come up in time.

![A free diver shooting a line at an old sponge boat lying on the sea bed](docs/screenshot.jpg)

Play it at **https://www.umut-karadurmus.com/projects/zipkin**

## How it plays

- A day is five dives, from morning to sunset, over one bay grown from a seed: cliffs, shelves, caves with air pockets,
  four wrecks, currents, old fishing nets and about eighty finds.
- What you hook is only yours once you surface at the boat. Run out of breath and that dive's net stays in the sea. A dive lasts two and a half minutes; the boat's bell rings twenty seconds before the end, and staying down past it costs the net.
- Heavy pieces slow you down. Deeper finds, and several finds in one breath, are worth more. Sets earn a bonus.
- Between dives, pick one of three pieces of gear: lungs, fins, a longer line, a lamp, a bigger net, a lead belt.
- Jellyfish, urchins and the moray cost breath or cargo. No animal is ever hurt.
- Each of the 30 finds has a museum card with a short true note.
- **Dive day** uses a random bay; **Today's bay** is the same for everyone on a UTC day.

## Controls

| | Swim | Shoot |
| --- | --- | --- |
| Touch | drag anywhere | tap (a second finger works while swimming) |
| Mouse | hold the button | click, or right click |
| Keyboard | arrows or WASD | Space (aims at the nearest find) |

P or Escape pauses, M mutes. There is a "less motion" switch, and `prefers-reduced-motion` is honoured.

## How it works

TypeScript without runtime dependencies. Every picture is drawn with Canvas 2D and every sound made with Web Audio.

- `src/core`: the simulation at 60 ticks a second: seeded, no DOM, no clock, its own trigonometry. A run is a mode, a
  seed and the recorded inputs; `replay()` computes the same score on a server.
- `src/render`: terrain painted tile by tile and cached; sea life, the diver and light drawn live.
- `src/ui`, `src/audio`, `src/app`: screens, sound, input and the loop.

## Commands

```sh
npm ci
npm run dev                      # local server
npm run check                    # types, unit tests, build, verifier, size budget
npm run test:e2e -- --build      # browser tests (needs Chrome; set CHROME_PATH if it is elsewhere)
```

## Embedding

Put the built `dist/` folder in an iframe. The page may send `{ target: 'zipkin', type: 'pause' | 'resume' }`,
`{ target: 'zipkin', type: 'mute', muted }` and `{ target: 'zipkin', type: 'host', leaderboard: true }`; the game posts
`ready`, `gameover` and `submit` messages (see `src/contracts.ts`). `npm run build:verify` builds the server-side
verifier in `dist-verify/`.

## Licence

MIT, see [LICENSE](LICENSE).

## Türkçe

1964 yazında Ege'de serbest dalış. Avlanmak yok: zıpkınının ipi yalnızca denizin sakladığı şeyleri çeker. Beş dalışlık
bir günde amforalar, batık parçaları ve efsanevi eserler çıkar; nefesine dikkat et ve tekneye zamanında dön. Parmağını
sürükleyerek yüz, dokunarak zıpkın at. Oyun Türkçe ve İngilizcedir.
