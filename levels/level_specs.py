C, S, L = "coral", "sky", "lime"
# cl(c, x, y, n, dx, dy, per): n sheep of colour c in a grid whose first sheep is at (x, y),
# dx/dy apart, `per` sheep per row.
def cl(c, x, y, n, dx=34, dy=34, per=3):
    return [(c, x + (i % per) * dx, y + (i // per) * dy) for i in range(n)]
# N: (title, seed, sheep [(colour, x, y)], lanes [str], hedges [(x, y, w, h)])
# lanes: one string per lane, front dog first ("CS" = coral dog in front of a sky dog); exactly one dog per
# sheep per colour. Gates are spread over y 1070 by lane (see gen_levels.py).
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
}
