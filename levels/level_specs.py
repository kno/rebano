C, S, L = "coral", "sky", "lime"
# cl(c, x, y, n, dx, dy, per): n sheep of colour c in a grid whose first sheep is at (x, y),
# dx/dy apart, `per` sheep per row.
def cl(c, x, y, n, dx=34, dy=34, per=3):
    return [(c, x + (i % per) * dx, y + (i // per) * dy) for i in range(n)]
# N: (title, seed, sheep [(colour, x, y)], lanes [str], hedges [(x, y, w, h)][, jump][, gates])
# Optional 6th element `jump` (True) sets LevelDef.jump: a dog may leap the single hedge blocking its
# sight. Omitted = False. gen_levels.py emits `jump = true` into the .tres when set.
# Optional 7th element `gates` [(x, y, w, h, on)] sets LevelDef.gates: door segments that start closed (they
# block sight and dog movement like hedges; sheep pass through them) and open on `on` = "release:<colour>"
# (a dog of that colour is released) or "ticks:<n>" (the sim tick reaches n); an opened gate stops blocking
# and casts no shadow. gen_levels.py emits `gates = [...]` into the .tres when set. A closed gate is never
# jumpable: in a jump level it must open first for a lone hedge behind it to become leappable.
# lanes: one string per lane, front dog first ("CS" = coral dog in front of a sky dog); exactly one dog per
# sheep per colour. Dog gates are spread over y 1070 by lane (see gen_levels.py).
LEVELS = {
 1: ("Primer perro", 11, cl(C,200,620,2,34,34,2)+cl(S,470,620,2,34,34,2), ["CS","SC"], []),
 2: ("Dos de un color", 12, cl(C,190,560,3,34,34,3)+cl(S,480,600,2,34,34,2), ["CS","CS","C"], [(150,640,80,24)]),
 3: ("Un seto", 13, cl(C,200,800,2,34,34,2)+cl(S,420,800,2,34,34,2)+cl(L,330,500,2,34,34,2), ["CL","SC","LS"], [(150,720,200,24)]),
 4: ("Tras la valla", 14, cl(C,150,780,2,34,34,2)+cl(S,480,780,2,34,34,2)+cl(L,300,560,2,34,34,2), ["CSL","LC","S"], [(320,700,24,160)]),
 5: ("Cada perro a lo suyo", 57, cl(C,150,740,2,34,34,2)+cl(S,480,820,2,34,34,2)+cl(L,300,560,2,34,34,2), ["CS","LC","SL"], [(200,700,24,100)]),
 6: ("Un pasillo", 67, cl(C,150,780,3,34,34,3)+cl(S,480,780,2,34,34,2)+cl(L,300,560,2,34,34,2), ["CSL","SCL","C"], [(240,700,24,70),(380,700,24,70)]),
 7: ("Pasto escondido", 102, cl(C,200,560,2,34,34,2)+cl(S,430,800,3,34,34,3)+cl(L,330,450,2,34,34,2), ["CSL","SLC","S"], [(365,730,140,24)]),
 8: ("Rodear el seto", 18, cl(C,200,560,3,34,34,3)+cl(S,430,800,3,34,34,3)+cl(L,330,450,2,34,34,2), ["CSL","SCL","SC"], [(380,730,100,24)]),
 9: ("Dos setos", 102, cl(C,200,560,3,34,34,3)+cl(S,430,800,3,34,34,3)+cl(L,330,450,2,34,34,2), ["CSL","SC","LS","C"], [(380,730,100,24),(230,690,24,50)]),
 10: ("El laberinto", 22, cl(C,180,800,3,34,34,3)+cl(S,430,800,3,34,34,3)+cl(L,330,450,2,34,34,2), ["CS","SL","LC","SC"], [(130,730,170,24),(480,900,40,24)]),
 # Levels 11-13: the jump milestone (S3). Every lime sheep sits behind a single hedge no gate can
 # see past, so its dogs must leap; other hedges keep working as plain-sight blockers (and in 12-13
 # two intersecting hedges that cannot be leapt at all). Validated with tools/validate.gd.
 11: ("El primer salto", 33, cl(C,150,780,3,34,34,3)+cl(S,430,800,2,34,34,2)+cl(L,300,420,2,34,34,2), ["CLC","SC","LS"], [(230,600,260,24),(130,900,40,24)], True),
 12: ("El seto cruzado", 41, cl(C,150,780,3,34,34,3)+cl(S,430,780,3,34,34,3)+cl(L,330,450,2,34,34,2), ["CS","SL","LC","SC"], [(240,600,240,24),(400,850,120,24),(470,820,24,110)], True),
 13: ("Ni saltando", 73, cl(C,150,600,3,34,34,3)+cl(S,430,800,3,34,34,3)+cl(L,330,450,2,34,34,2), ["CS","SL","LC","SC"], [(110,700,200,24),(450,880,80,24),(470,840,24,120)], True),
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
 # 16 «Puerta y salto»: jump level, four lanes. A free sky dog and a free lime jumper keep the early
 # game moving; a ticks door holds the second sky dog (the win needs it, so the clock must run first);
 # a release:sky door stacked over the milestone hedge hides the last lime lane until a sky dog goes
 # out — then the hedge alone is leappable.
 16: ("Puerta y salto", 97, cl(C,150,780,3,34,34,3)+cl(S,430,800,2,34,34,2)+cl(L,300,420,2,34,34,2), ["CCC","S","SL","L"], [(230,600,260,24)], True,
      [(400,660,45,24,"release:sky"), (330,945,45,24,"ticks:180")]),
}

# Levels 11-13 carry the optional 6th spec element (jump=True); gen_levels.py emits `jump = true`
# into their .tres, so regenerating them keeps the flag. Levels 14-16 carry the optional 7th element
# (gates); gen_levels.py emits `gates = [...]` into their .tres.
