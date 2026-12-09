# Crea un DXF de prueba parecido a los planos de Ricardo: muros de doble línea por capas,
# fachada curva, tabiques, puerta con su arco, ventana, textos de recintos, sombreados,
# y una segunda planta metida en un bloque e insertada 20 m más arriba.
import ezdxf, math, sys
doc = ezdxf.new('R2013'); doc.header['$INSUNITS'] = 6
msp = doc.modelspace()
for n in ['04E-Murs', '06D-Envans', '06D-Fusteries', '06D-Vidre', '01C-text', '08M-Cotes', '06D-Hatch murs', 'TEXT CARATULA']:
    doc.layers.add(n)

def planta(sp, dy=0):
    L = lambda a, b, capa: sp.add_line((a[0], a[1] + dy), (b[0], b[1] + dy), dxfattribs={'layer': capa})
    M = '04E-Murs'
    # muro inferior (30 cm) con ventana de 3.0 a 4.2
    for x0, x1 in [(0, 3.0), (4.2, 12)]:
        L((x0, 0), (x1, 0), M); L((max(x0, 0.3), 0.3), (min(x1, 11.7), 0.3), M)
    L((3.0, 0), (3.0, 0.3), M); L((4.2, 0), (4.2, 0.3), M)
    L((3.0, 0.15), (4.2, 0.15), '06D-Vidre'); L((3.0, 0.1), (4.2, 0.1), '06D-Vidre')
    # muro izquierdo y superior
    L((0, 0), (0, 9), M); L((0.3, 0.3), (0.3, 8.7), M)
    L((0, 9), (8, 9), M); L((0.3, 8.7), (8, 8.7), M)
    # fachada curva (arco de radio 4 / 3.7 centrado en (8, 5)) uniendo (8,9) con (12,5)
    sp.add_arc((8, 5 + dy), 4.0, 0, 90, dxfattribs={'layer': M})
    sp.add_arc((8, 5 + dy), 3.7, 0, 90, dxfattribs={'layer': M})
    # muro derecho de (12,0) a (12,5)
    L((12, 0), (12, 5), M); L((11.7, 0.3), (11.7, 5), M)
    # tabique de 10 cm en x=6 con puerta de 0.8 entre y=4 y 4.8
    E = '06D-Envans'
    for y0, y1 in [(0.3, 4.0), (4.8, 8.7)]:
        L((5.95, y0), (5.95, y1), E); L((6.05, y0), (6.05, y1), E)
    sp.add_arc((6.05, 4.0 + dy), 0.8, 0, 90, dxfattribs={'layer': '06D-Fusteries'})
    L((6.05, 4.0), (6.85, 4.0), '06D-Fusteries')
    # tabique inclinado (45°) de 10 cm
    s = 0.05 * math.sqrt(2)
    L((0.3 + s, 6.0 - s + 0), (2.3 + s, 8.0 - s), E); L((0.3 - s, 6.0 + s), (2.3 - s, 8.0 + s), E)
    # cotas (no son muros)
    L((0, -1), (12, -1), '08M-Cotes')
    # textos de recintos y sombreado
    sp.add_mtext('SALÓ\\P25,40 m²', dxfattribs={'layer': '01C-text', 'insert': (2.5, 3 + dy), 'char_height': 0.2})
    sp.add_mtext('HABITACIÓ\\P18,10 m²', dxfattribs={'layer': '01C-text', 'insert': (8.5, 3 + dy), 'char_height': 0.2})
    h = sp.add_hatch(color=8, dxfattribs={'layer': '06D-Hatch murs'})
    h.paths.add_polyline_path([(0, dy), (3, dy), (3, 0.3 + dy), (0.3, 0.3 + dy), (0.3, 9 + dy), (0, 9 + dy)], is_closed=True)

planta(msp, 0)
b = doc.blocks.new('PLANTA_1')
planta(b, 0)
msp.add_blockref('PLANTA_1', (0, 20), dxfattribs={'layer': '0'})
# marco de lámina lejos (no debe salir como muro)
msp.add_lwpolyline([(-5, -5), (40, -5), (40, 40), (-5, 40)], close=True, dxfattribs={'layer': 'TEXT CARATULA'})
doc.saveas(sys.argv[1])
