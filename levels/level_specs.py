C, S, L = "coral", "sky", "lime"
# cl(c, x, y, n, dx, dy, per): n sheep of colour c in a grid whose first sheep is at (x, y),
# dx/dy apart, `per` sheep per row.
def cl(c, x, y, n, dx=34, dy=34, per=3):
    return [(c, x + (i % per) * dx, y + (i // per) * dy) for i in range(n)]
# N: (title, seed, sheep [(colour, x, y)], lanes [str], hedges [(x, y, w, h)][, jumps][, gates][, mud][, stones][, whistles])
# Optional 6th element `jumps` (int) sets LevelDef.jumps: jump power-up charges; arming one lets the next
# released dog leap over the single hedge blocking its sight. Omitted = 0 (no jump mechanic).
# Optional 7th element `gates` [(x, y, w, h, on)] sets LevelDef.gates: door segments that start closed (they
# block sight and dog movement like hedges; sheep pass through them) and open on `on` = "release:<colour>"
# (a dog of that colour is released) or "ticks:<n>" (the sim tick reaches n); an opened gate stops blocking
# and casts no shadow. gen_levels.py emits `gates = [...]` into the .tres when set. A closed gate is never
# jumpable: in a jump level it must open first for a lone hedge behind it to become leappable.
# Optional 8th element `mud` [(x, y, w, h)] sets LevelDef.mud: pools that slow the sheep whose centre is
# inside (velocity halved per step, Flock.mud_slow), so driven or scared sheep settle in or near the pool
# instead of scattering past it. Mud is never solid and never blocks sight or movement. gen_levels.py emits
# `mud = [...]` into the .tres when set (between `hedges` and `jump`, matching the LevelDef property order).
# Optional 9th element `stones` (int) sets LevelDef.stones: stone power-up charges for the level (a thrown
# stone makes its impact point a threat the sheep flee for 30 ticks, LevelSim.throw_stone). Omitted = 0.
# Optional 10th element `whistles` (int) sets LevelDef.whistles: whistle power-up charges (recalls the dog
# that is out back to the end of its lane, unused, LevelSim.whistle). Omitted = 0. gen_levels.py emits
# `stones = n` / `whistles = n` into the .tres when set (after `gates`, matching the LevelDef property order).
# lanes: one string per lane, front dog first ("CS" = coral dog in front of a sky dog); exactly one dog per
# sheep per colour. Dog gates are spread over y 1070 by lane (see gen_levels.py).
LEVELS = {
 1: ("Primer perro", 11, cl(C,200,620,2,34,34,2)+cl(S,470,620,2,34,34,2), ["CS","SC"], []),
 2: ("Dos de un color", 12, cl(C,190,560,3,34,34,3)+cl(S,480,600,2,34,34,2), ["CS","CS","C"], [(150,640,80,24)]),
 3: ("Un seto", 13, cl(C,200,800,2,34,34,2)+cl(S,420,800,2,34,34,2)+cl(L,330,500,2,34,34,2), ["CL","SC","LS"], [(150,720,200,24)]),
 4: ("Tras la valla", 14, cl(C,150,780,2,34,34,2)+cl(S,480,780,2,34,34,2)+cl(L,300,560,2,34,34,2), ["CSL","SL","C"], [(320,720,24,140)]),
 5: ("Cada perro a lo suyo", 57, cl(C,150,740,2,34,34,2)+cl(S,480,820,2,34,34,2)+cl(L,300,560,2,34,34,2), ["CS","LC","SL"], [(200,700,24,100)]),
 6: ("Un pasillo", 67, cl(C,150,780,3,34,34,3)+cl(S,480,780,2,34,34,2)+cl(L,300,560,2,34,34,2), ["CSL","SCL","C"], [(240,700,24,70),(380,700,24,70)]),
 7: ("Pasto escondido", 102, cl(C,200,560,2,34,34,2)+cl(S,430,800,3,34,34,3)+cl(L,330,450,2,34,34,2), ["CSL","SLC","S"], [(365,730,140,24)]),
 8: ("Rodear el seto", 18, cl(C,200,560,3,34,34,3)+cl(S,430,800,3,34,34,3)+cl(L,330,450,2,34,34,2), ["CSL","SCL","SC"], [(380,730,100,24)]),
 9: ("Dos setos", 102, cl(C,200,560,3,34,34,3)+cl(S,430,800,3,34,34,3)+cl(L,330,450,2,34,34,2), ["CSL","SC","LS","C"], [(380,730,100,24),(230,690,24,50)]),
 10: ("El laberinto", 22, cl(C,180,800,3,34,34,3)+cl(S,430,800,3,34,34,3)+cl(L,330,450,2,34,34,2), ["CS","SL","LC","SC"], [(130,730,170,24),(480,900,40,24)]),
 # Levels 11-13: the jump milestone (S3). Every lime sheep sits behind a single hedge no gate can
 # see past, so its dogs must leap; other hedges keep working as plain-sight blockers (and in 12-13
 # two intersecting hedges that cannot be leapt at all). Validated with tools/validate.gd.
 11: ("El primer salto", 33, cl(C,150,780,3,34,34,3)+cl(S,430,800,2,34,34,2)+cl(L,300,420,2,34,34,2), ["CLC","SC","LS"], [(230,600,260,24),(130,900,40,24)], 2),
 12: ("El seto cruzado", 41, cl(C,150,780,3,34,34,3)+cl(S,430,780,3,34,34,3)+cl(L,330,450,2,34,34,2), ["CS","SL","LC","SC"], [(240,600,240,24),(400,850,120,24),(470,820,24,110)], 2),
 13: ("Ni saltando", 73, cl(C,150,600,3,34,34,3)+cl(S,430,800,3,34,34,3)+cl(L,330,450,2,34,34,2), ["CS","SL","LC","SC"], [(110,700,200,24),(450,880,80,24),(470,840,24,120)], 3),
 # Levels 14-16: the gate milestone (S3). Every level hides at least one release behind a gate and adds
 # a ticks gate that forces ordering or timing. Validated with tools/validate.gd.
 # 14 «La puerta cerrada»: doors only. A release:sky door across the middle hides both lime lanes until a
 # sky dog goes out; a ticks door keeps the third coral dog (lane 1 back) waiting.
 14: ("La puerta cerrada", 29, cl(C,150,780,3,34,34,3)+cl(S,430,800,2,34,34,2)+cl(L,300,420,2,34,34,2), ["CLC","SC","LS"], [], False,
      [(240,560,160,24,"release:sky"), (225,890,70,24,"ticks:120")]),
 # 15 «Puerta tras puerta»: the first coral dog (the only one that can see at the start) opens a wide
 # release:coral door that hides both sky lanes and the far coral dog; a ticks door high above the lime
 # sheep holds both lime dogs (lane tails, so no queue jams) until the clock runs; a hedge shades the
 # far sky sheep so the lane-1 sky dog never takes it.
 15: ("Puerta tras puerta", 53, cl(C,150,780,3,34,34,3)+cl(S,430,800,2,34,34,2)+cl(L,300,450,2,34,34,2), ["CS","CS","CLL"], [(410,895,30,24)], False,
      [(260,945,150,24,"release:coral"), (325,520,45,24,"ticks:80")]),
 # 16 «Puerta y salto»: jump level, sealed lime pocket top-left (L-shaped hedge plus the field edges, pen
 # inside it), so no sight line or sheep path bypasses it: the lime dogs can only see it over the bottom
 # hedge (one blocker, leappable with a charge) and the release:sky door across the lane-0 lime column
 # keeps that lane blind until a sky dog has gone out. The ticks:180 door across both sky columns holds
 # the sky dogs until the clock runs, so the order is ticks -> sky release -> jump, never circular.
 16: ("Puerta y salto", 97, cl(C,150,780,3,34,34,3)+cl(S,250,800,1,34,34,1)+cl(S,430,800,1,34,34,1)+cl(L,120,250,1,34,34,1)+cl(L,160,320,1,34,34,1), ["SL","SL","CC","C"], [(254,130,24,314), (70,444,208,24)], 2,
      [(130,945,45,24,"release:sky"), (100,1040,170,24,"ticks:120")], {}, 0, 0, {"lime": (70, 300)}),
 # Levels 17-19: the mud milestone (S3). Validated with tools/validate.gd; each is triangulated by
 # emptying its pool (the win rate must change — it does, see the per-level notes below).
 # The save, in all three: the second coral sheep (360,800) sits on the charge transits of the sky dog
 # (gate 287.5) and the lime dog (gate 432.5); driving past scares it right into the hedge at x 460, whose
 # shadow hides the clean settle spot from the second coral dog's gate (577.5, beyond the hedge). The pool
 # (310..420) halves the velocity of the sheep whose centre is inside, stopping the muddy one short of the
 # hedge, in sight — so the next coral dog still sees it and herds it home. Empty the pool and the clean
 # sheep is hidden and those orders are lost (the triangulation below).
 # 17 «El lodazal»: introduction — the save on its own, six dogs. 100% of orders win with the pool,
 # 96.5% without it (orders starting with the first coral dog fall from 30/30 to 3/30).
 17: ("El lodazal", 61, cl(C,300,800,2,60,34,2)+cl(S,520,350,2,50,80,1)+cl(L,140,320,2,34,34,2), ["C","SL","L","CS"], [(460,700,24,160)], False,
      [], [(310,740,110,120)]),
 # 18 «Barro y seto»: the same save with a third sky sheep by the sky pen (inert, short drive home) —
 # seven dogs and a bigger order space. 100% with the pool, 98.8% without it.
 18: ("Barro y seto", 83, cl(C,300,800,2,60,34,2)+cl(S,520,350,3,50,80,2)+cl(L,140,320,2,34,34,2), ["C","SL","L","CSS"], [(460,700,24,160)], False,
      [], [(310,740,110,120)]),
 # 19 «Lodo y puerta»: capstone — the save plus a ticks:90 gate fencing the lime pasture (top left) until
 # the clock runs, so no lime dog can be released before a first outing has aged the ticks. Two mechanics;
 # the pool is decisive: 100% of orders win with it, 61.3% without (every order starting with the first
 # coral dog loses without it — its charge is what scares the sheep into the hedge here).
 19: ("Lodo y puerta", 107, cl(C,300,800,2,60,34,2)+cl(S,520,350,2,50,80,1)+cl(L,140,320,2,34,34,2), ["C","SL","L","CS"], [(460,700,24,160)], False,
      [(100,450,160,24,"ticks:90")], [(310,740,110,120)]),
 # Levels 20-22: the power-up milestone (S3). Validated with tools/validate.gd (which plays plain
 # orders, no power-up buttons); see the per-level notes for the triangulation.
 # 20 «La piedra»: introduction — one coral sheep hides in the hedge's shadow (no coral gate sees it),
 # so a plain run blocks on it (validated 0% of plain orders); a stone thrown near it scatters it out of
 # the shadow into the open, where any coral dog herds it (the post-scatter state validates 100% across
 # the whole open field — every landing point outside the shadow box wins). Two charges: the scatter only
 # clears the box on a sideways throw, so a missed throw can be retried.
 20: ("La piedra", 131, cl(C,180,820,1)+cl(C,290,400,1)+cl(S,520,820,2,40,34,2), ["CS","CS"], [(150,540,280,24)], False,
      [], [], 2, 0),
 # 21 «Piedra entre setos»: ordering level — a ticks:90 door fences the sky lanes until the clock runs and a
 # vertical hedge shades one lime cluster, so plain orderings strand sheep; the two stones are the rescue
 # tool for a human who strands one (scatter it out of the shadow), and the level also validates with the
 # door open for the late orders. Design fixed mid-review: six sheep need six dogs (lanes were five).
 21: ("Piedra entre setos", 151, cl(C,300,800,2,60,34,2)+cl(S,520,350,2,50,80,1)+cl(L,140,320,2,34,34,2), ["CS","SL","LC"], [(460,700,24,160)], False,
      [(100,450,160,24,"ticks:90")], [], 2, 0),
 # 22 «La piedra maestra»: capstone — a coral sheep hides in the hedge shadow (plain 0%); the stone
 # scatters it into the open below. (design pending validation)
 22: ("La piedra maestra", 149, cl(C,180,850,1)+cl(C,280,450,1)+cl(S,520,820,2,40,34,2), ["CS","CS"], [(140,600,290,24)], False,
      [], [], 3, 0),
}

# Levels 11-13 carry the optional 6th spec element (jumps=N); gen_levels.py emits `jumps = N`
# into their .tres, so regenerating them keeps the flag. Levels 14-16 carry the optional 7th element
# (gates); gen_levels.py emits `gates = [...]` into their .tres. Levels 17-19 carry the optional 8th
# element (mud); gen_levels.py emits `mud = [...]` into their .tres.
