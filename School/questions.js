/* =====================================================================
   OTÁZKY pro stránku Škola. Každá sada = jeden test.
   Typy otázek:
     { t: 'mc',  q: 'otázka', a: ['SPRÁVNÁ', 'špatná', 'špatná', ...], e: 'vysvětlení' }   (správná je vždy první, stránka je zamíchá)
     { t: 'txt', q: 'otázka', a: ['odpověď', 'jiná přijatelná odpověď'], e: '...' }      (nezáleží na velkých písmenech ani na háčcích)
     { t: 'num', gen: () => ({ q, a: číslo, unit: 'N', e }) }                            (příklad, pokaždé s jinými čísly)
   ===================================================================== */
(() => {
  // náhodné číslo od min do max po krocích step
  const r = (min, max, step = 1) => +(min + step * Math.floor(Math.random() * (Math.round((max - min) / step) + 1))).toFixed(6);
  // číslo s desetinnou čárkou
  const cz = n => String(+(+n).toFixed(3)).replace('.', ',');
  const g = 9.8;

  window.SCHOOL_SETS = [
    {
      id: 'fyzika-dynamika',
      subject: 'Fyzika',
      title: 'Dynamika a Newtonovy zákony',
      note: 'Počítej s g = 9,8 m/s². Desetinná čísla piš s čárkou nebo tečkou.',
      questions: [
        /* ---------- 1. Základní pojmy a síla ---------- */
        { t: 'mc', q: 'Co je dynamika?', a: ['Část fyziky, která zkoumá příčiny pohybu těles a síly, které na ně působí', 'Část fyziky, která popisuje jen dráhu a rychlost, bez příčin pohybu', 'Nauka o teple a teplotě', 'Nauka o elektrickém proudu'], e: 'Dynamika se zabývá příčinami pohybu: silami.' },
        { t: 'mc', q: 'Jaká je jednotka síly?', a: ['Newton (N)', 'Joule (J)', 'Watt (W)', 'Kilogram (kg)'], e: 'Síla se měří v newtonech.' },
        { t: 'mc', q: '1 N je rovno:', a: ['1 kg·m/s²', '1 kg·m/s', '1 kg·m²', '1 J/s'], e: 'Z F = m·a: kg · m/s² = N.' },
        { t: 'mc', q: 'Síla je vektorová veličina. Co to znamená?', a: ['Má velikost i směr', 'Má jen velikost', 'Je vždy kladná', 'Nemá jednotku'], e: 'Vektor = velikost + směr (kreslíme ho šipkou).' },
        { t: 'mc', q: 'Která z těchto sil působí jen při vzájemném kontaktu (ne na dálku)?', a: ['Třecí', 'Gravitační', 'Magnetická', 'Elektrická'], e: 'Gravitační, magnetická a elektrická síla působí i na dálku; tření jen při dotyku.' },
        { t: 'mc', q: 'Jakou má partnerská síla velikost a směr?', a: ['Stejnou velikost, opačný směr', 'Stejnou velikost, stejný směr', 'Poloviční velikost, opačný směr', 'Dvojnásobnou velikost, opačný směr'], e: 'Partnerská síla: stejná velikost, opačný směr, prohozený původce a cíl.' },
        { t: 'txt', q: 'Jak se jmenuje těleso, které sílu způsobuje?', a: ['původce', 'puvodce sily', 'původce síly'], e: 'Každá síla má původce (kdo ji způsobuje) a cíl (na koho působí).' },
        { t: 'txt', q: 'Jak se jmenuje těleso, na které síla působí?', a: ['cíl', 'cil sily', 'cíl síly'], e: 'Původce sílu způsobuje, cíl je těleso, na které působí.' },
        { t: 'mc', q: 'Čím se liší síla a její partnerská síla?', a: ['Mají prohozeného původce a cíl', 'Mají jiného původce, ale stejný cíl', 'Působí v jiném čase', 'Jedna je vždy gravitační'], e: 'U partnerské síly se původce a cíl prohodí.' },

        /* ---------- 2. Newtonovy zákony ---------- */
        { t: 'txt', q: 'Jak se jinak říká 1. Newtonovu zákonu? Zákon …', a: ['setrvačnosti', 'zákon setrvačnosti'], e: '1. NZ = zákon setrvačnosti.' },
        { t: 'txt', q: 'Jak se jinak říká 2. Newtonovu zákonu? Zákon …', a: ['síly', 'zákon síly'], e: '2. NZ = zákon síly, F = m·a.' },
        { t: 'txt', q: 'Jak se jinak říká 3. Newtonovu zákonu? Zákon …', a: ['akce a reakce', 'zákon akce a reakce'], e: '3. NZ = zákon akce a reakce.' },
        { t: 'mc', q: 'Na těleso nepůsobí žádné síly (nebo je jejich výslednice nulová). Co těleso dělá?', a: ['Setrvává v klidu nebo v rovnoměrném přímočarém pohybu', 'Vždy se zastaví', 'Zrychluje', 'Pohybuje se po kružnici'], e: '1. NZ: Fv = 0 → klid nebo rovnoměrný přímočarý pohyb.' },
        { t: 'mc', q: 'Auto jede stálou rychlostí po rovné silnici. Jaká je výsledná síla?', a: ['Nulová', 'Ve směru jízdy', 'Proti směru jízdy', 'Rovná tíhové síle auta'], e: 'Stálá rychlost → a = 0 → Fv = 0.' },
        { t: 'mc', q: 'Zrychlení tělesa je podle 2. NZ…', a: ['přímo úměrné síle a nepřímo úměrné hmotnosti', 'nepřímo úměrné síle a přímo úměrné hmotnosti', 'přímo úměrné síle i hmotnosti', 'na síle nezávislé'], e: 'a = F / m.' },
        { t: 'mc', q: 'Síla na těleso se zdvojnásobí, hmotnost zůstane stejná. Zrychlení bude:', a: ['dvojnásobné', 'poloviční', 'stejné', 'čtyřnásobné'], e: 'a = F/m: dvakrát větší F → dvakrát větší a.' },
        { t: 'mc', q: 'Hmotnost tělesa se zdvojnásobí, síla zůstane stejná. Zrychlení bude:', a: ['poloviční', 'dvojnásobné', 'stejné', 'čtvrtinové'], e: 'a = F/m: dvakrát větší m → poloviční a.' },
        { t: 'mc', q: 'Proč se akce a reakce navzájem neruší?', a: ['Každá působí na jiné těleso', 'Nejsou stejně velké', 'Nepůsobí ve stejnou chvíli', 'Ruší se, vždy se vyruší'], e: 'Akce a reakce vznikají i zanikají současně, ale každá působí na jiné těleso.' },
        { t: 'mc', q: 'Jak se zapisuje 3. Newtonův zákon?', a: ['F₁₂ = −F₂₁', 'F = m·a', 'Fv = 0', 'Fg = m·g'], e: 'Akce = −reakce: stejně velké, opačného směru.' },

        /* ---------- 3. Skládání sil ---------- */
        { t: 'txt', q: 'Jak se nazývá jediná síla, která nahradí účinky více sil působících současně?', a: ['výslednice', 'výslednice sil', 'výsledná síla'], e: 'Princip superpozice: Fv = F₁ + F₂ + … (vektorově).' },
        { t: 'mc', q: 'Trojúhelníkové pravidlo (síly „za sebou“):', a: ['Konec první šipky napojíš na začátek druhé; výslednice vede od začátku první ke konci poslední', 'Obě šipky vedeš z jednoho bodu a doplníš rovnoběžník', 'Šipky položíš vedle sebe a sečteš jejich délky vždy', 'Delší šipku zkrátíš o kratší'], e: 'Za sebe = trojúhelník, ze společného bodu = rovnoběžník.' },
        { t: 'mc', q: 'Rovnoběžníkové pravidlo (síly ze společného působiště):', a: ['Doplníš rovnoběžník; úhlopříčka ze společného bodu je výslednice', 'Konec první šipky napojíš na začátek druhé', 'Výslednice je vždy ta delší síla', 'Výslednice je kolmá na obě síly'], e: 'Úhlopříčka rovnoběžníku vycházející ze společného bodu = výslednice.' },
        { t: 'mc', q: 'Dvě síly jsou na sebe kolmé. Jak spočítáš velikost výslednice?', a: ['Pythagorovou větou: Fv = √(F₁² + F₂²)', 'Fv = F₁ + F₂', 'Fv = F₁ − F₂', 'Fv = F₁ · F₂'], e: 'Kolmé síly tvoří pravoúhlý trojúhelník.' },
        { t: 'num', gen: () => { const a = r(5, 60, 5), b = r(5, 40, 5); return { q: `Na těleso působí dvě síly stejným směrem: ${a} N a ${b} N. Jak velká je výslednice?`, a: a + b, unit: 'N', e: `Stejný směr: Fv = F₁ + F₂ = ${a} + ${b} = ${a + b} N.` }; } },
        { t: 'num', gen: () => { const b = r(20, 200, 10), a = b + r(10, 150, 10); return { q: `Bednu táhneš silou ${a} N a tření ji brzdí silou ${b} N. Jak velká je výsledná síla?`, a: a - b, unit: 'N', e: `Opačný směr: Fv = F₁ − F₂ = ${a} − ${b} = ${a - b} N.` }; } },
        { t: 'num', gen: () => { const k = r(1, 8), [p, s, h] = [[3, 4, 5], [6, 8, 10], [5, 12, 13]][r(0, 2)]; return { q: `Dvě síly ${p * k} N a ${s * k} N působí kolmo na sebe. Jak velká je výslednice?`, a: h * k, unit: 'N', e: `Fv = √(${p * k}² + ${s * k}²) = ${h * k} N.` }; } },

        /* ---------- 4. Vzorce a výpočty ---------- */
        { t: 'num', gen: () => { const m = r(2, 60), a = r(0.5, 5, 0.5); return { q: `Těleso o hmotnosti ${m} kg zrychluje se zrychlením ${cz(a)} m/s². Jak velká výsledná síla na něj působí?`, a: m * a, unit: 'N', e: `F = m · a = ${m} · ${cz(a)} = ${cz(m * a)} N.` }; } },
        { t: 'num', gen: () => { const m = r(2, 20), a = r(1, 6, 0.5), F = m * a; return { q: `Na těleso o hmotnosti ${m} kg působí výsledná síla ${cz(F)} N. Jaké má zrychlení?`, a, unit: 'm/s²', e: `a = F / m = ${cz(F)} / ${m} = ${cz(a)} m/s².` }; } },
        { t: 'num', gen: () => { const m = r(0.5, 2.5, 0.1); return { q: `Auto má hmotnost ${cz(m)} t. Jak velká je jeho tíhová síla?`, a: m * 1000 * g, unit: 'N', e: `Nejdřív převod: ${cz(m)} t = ${cz(m * 1000)} kg. Fg = m · g = ${cz(m * 1000)} · 9,8 = ${cz(m * 1000 * g)} N.` }; } },
        { t: 'num', gen: () => { const m = r(100, 900, 50); return { q: `Jablko má hmotnost ${m} g. Jak velká je jeho tíhová síla?`, a: m / 1000 * g, unit: 'N', e: `${m} g = ${cz(m / 1000)} kg. Fg = ${cz(m / 1000)} · 9,8 = ${cz(m / 1000 * g)} N.` }; } },
        { t: 'num', gen: () => { const v = [36, 54, 72, 90, 108][r(0, 4)], t = [2, 4, 5, 10][r(0, 3)]; return { q: `Auto se rozjede z klidu na ${v} km/h za ${t} s. Jaké má zrychlení?`, a: v / 3.6 / t, unit: 'm/s²', e: `${v} km/h : 3,6 = ${cz(v / 3.6)} m/s. a = (v − v₀) / t = ${cz(v / 3.6)} / ${t} = ${cz(v / 3.6 / t)} m/s².` }; } },
        { t: 'num', gen: () => { const a = r(1, 4, 0.5), t = r(2, 10); return { q: `Těleso se rozjíždí z klidu se zrychlením ${cz(a)} m/s². Jakou dráhu urazí za ${t} s?`, a: a * t * t / 2, unit: 'm', e: `s = ½ · a · t² = 0,5 · ${cz(a)} · ${t}² = ${cz(a * t * t / 2)} m.` }; } },
        { t: 'num', gen: () => { const a = r(0.5, 4, 0.5), t = r(2, 12); return { q: `Těleso se rozjíždí z klidu se zrychlením ${cz(a)} m/s². Jakou rychlost má po ${t} s?`, a: a * t, unit: 'm/s', e: `v = a · t = ${cz(a)} · ${t} = ${cz(a * t)} m/s.` }; } },
        { t: 'mc', q: 'Jak převedeš km/h na m/s?', a: ['Vydělíš 3,6', 'Vynásobíš 3,6', 'Vydělíš 1000', 'Vynásobíš 60'], e: '1 m/s = 3,6 km/h, takže km/h : 3,6 = m/s.' },
        { t: 'mc', q: 'Do vzorce a = Fv / m dosazuješ:', a: ['výslednou sílu', 'vždy jen tažnou sílu', 'tíhovou sílu', 'třecí sílu'], e: 'Zrychlení způsobuje výsledná síla, ne jen jedna ze sil.' },
        { t: 'num', gen: () => { const k = r(1, 9); return { q: `Převeď ${k} kN na newtony.`, a: k * 1000, unit: 'N', e: `kN → N: · 1000. ${k} kN = ${k * 1000} N.` }; } },

        /* ---------- 5. Typové úlohy ---------- */
        { t: 'num', gen: () => { const m = r(50, 400, 50), Ft = r(50, 300, 25), F = Ft + m * r(1, 3, 0.5); return { q: `Bednu o hmotnosti ${m} kg táhneme silou ${cz(F)} N, tření ji brzdí silou ${Ft} N. Jaké má bedna zrychlení?`, a: (F - Ft) / m, unit: 'm/s²', e: `Nejdřív výsledná síla: Fv = F − Ft = ${cz(F)} − ${Ft} = ${cz(F - Ft)} N. Pak a = Fv / m = ${cz(F - Ft)} / ${m} = ${cz((F - Ft) / m)} m/s².` }; } },
        { t: 'mc', q: 'Jeřáb zvedá (nebo spouští) břemeno stálou rychlostí. Tažná síla lana je:', a: ['F = m·g', 'F = m·(g + a)', 'F = m·(g − a)', 'F = 0'], e: 'Stálá rychlost → a = 0 → tažná síla se rovná tíhové síle.' },
        { t: 'mc', q: 'Výtah se rozjíždí nahoru (zrychluje). Tažná síla lana je:', a: ['F = m·(g + a)', 'F = m·(g − a)', 'F = m·g', 'F = m·a'], e: 'Musí překonat gravitaci a ještě těleso urychlit: F = Fg + m·a.' },
        { t: 'mc', q: 'Výtah zrychluje směrem dolů. Tažná síla lana je:', a: ['F = m·(g − a)', 'F = m·(g + a)', 'F = m·g', 'F = m·a'], e: 'Gravitace pomáhá: F = Fg − m·a.' },
        { t: 'num', gen: () => { const m = r(200, 1000, 100), a = r(0.5, 2, 0.5); return { q: `Výtah o hmotnosti ${m} kg se rozjíždí nahoru se zrychlením ${cz(a)} m/s². Jak velkou silou táhne lano?`, a: m * (g + a), unit: 'N', e: `F = m · (g + a) = ${m} · (9,8 + ${cz(a)}) = ${cz(m * (g + a))} N.` }; } },
        { t: 'num', gen: () => { const m = r(200, 1000, 100), a = r(0.5, 2, 0.5); return { q: `Výtah o hmotnosti ${m} kg se rozjíždí dolů se zrychlením ${cz(a)} m/s². Jak velkou silou táhne lano?`, a: m * (g - a), unit: 'N', e: `F = m · (g − a) = ${m} · (9,8 − ${cz(a)}) = ${cz(m * (g - a))} N.` }; } },
        { t: 'num', gen: () => { const m = r(1, 5, 0.5) * 100; return { q: `Jeřáb zvedá břemeno o hmotnosti ${m} kg stálou rychlostí. Jak velkou silou táhne lano?`, a: m * g, unit: 'N', e: `Stálá rychlost → F = Fg = m · g = ${m} · 9,8 = ${cz(m * g)} N.` }; } },
        { t: 'mc', q: 'Pevná kladka se dvěma závažími (m₁ > m₂). Jakou hmotnost dosadíš do a = Fv / m?', a: ['m₁ + m₂', 'm₁', 'm₂', 'm₁ − m₂'], e: 'Rozpohybovat se musí obě závaží najednou, proto součet hmotností.' },
        { t: 'mc', q: 'Pevná kladka se dvěma závažími (m₁ > m₂). Výsledná síla, která soustavu roztáčí, je:', a: ['Fg₁ − Fg₂', 'Fg₁ + Fg₂', 'Fg₁', 'm₁ · m₂ · g'], e: 'Fv je rozdíl tíhových sil obou závaží.' },
        { t: 'num', gen: () => { const m2 = r(1, 6), m1 = m2 + r(1, 4); return { q: `Na pevné kladce visí závaží ${m1} kg a ${m2} kg. Jaké je zrychlení soustavy?`, a: (m1 - m2) * g / (m1 + m2), unit: 'm/s²', e: `Fv = Fg₁ − Fg₂ = (${m1} − ${m2}) · 9,8 = ${cz((m1 - m2) * g)} N. Hmotnost obou: ${m1} + ${m2} = ${m1 + m2} kg. a = ${cz((m1 - m2) * g)} / ${m1 + m2} = ${cz((m1 - m2) * g / (m1 + m2))} m/s².` }; } }
      ]
    },

    {
      id: 'chemie-vazba',
      subject: 'Chemie',
      title: 'Periodická soustava a chemická vazba',
      note: 'Elektronegativity jsou vždy napsané v otázce, tabulku najdeš pod tlačítkem 📋 Tabulka. ΔX piš s čárkou nebo tečkou.',
      help: { label: '📋 Tabulka', title: 'Elektronegativita prvků', img: 'img/elektronegativita.png', credit: 'Autor: Nicolas Eynaud – Vlastní dílo' },
      questions: [
        /* ---------- Periodická soustava prvků ---------- */
        { t: 'mc', q: 'Kdo sestavil periodickou soustavu prvků?', a: ['Dmitrij Ivanovič Mendělejev', 'Bohuslav Brauner', 'Isaac Newton', 'Marie Curie-Skłodowská'], e: 'Ruský vědec D. I. Mendělejev (1869). Spolupracoval s českým chemikem Bohuslavem Braunerem.' },
        { t: 'mc', q: 'S kterým českým chemikem Mendělejev spolupracoval?', a: ['Bohuslav Brauner', 'Jaroslav Heyrovský', 'Jan Evangelista Purkyně', 'Otto Wichterle'], e: 'Mendělejev spolupracoval s Bohuslavem Braunerem.' },
        { t: 'mc', q: 'Kolik tehdy známých prvků Mendělejev uspořádal do systému?', a: ['63', '118', '92', '36'], e: 'Sestavil 63 tehdy známých prvků do systému.' },
        { t: 'mc', q: 'Periodický zákon říká, že vlastnosti prvků se periodicky opakují v závislosti na…', a: ['vzrůstajícím protonovém čísle', 'hmotnosti prvku', 'barvě prvku', 'počtu neutronů'], e: 'Vlastnosti prvků periodicky závisí na protonových číslech jejich atomů.' },
        { t: 'mc', q: 'S čím hlavně souvisí chemické vlastnosti prvků?', a: ['S uspořádáním elektronů ve valenční vrstvě', 'S počtem neutronů v jádře', 'S velikostí celého atomu', 'S teplotou tání'], e: 'Chemické vlastnosti souvisí zejména s uspořádáním elektronů ve valenční vrstvě atomu.' },
        { t: 'txt', q: 'Jak se nazývá svislý sloupec v periodické tabulce?', a: ['skupina'], e: 'Skupina = svislý sloupec, perioda = vodorovný řádek.' },
        { t: 'txt', q: 'Jak se nazývá vodorovný řádek v periodické tabulce?', a: ['perioda'], e: 'Perioda = vodorovný řádek, skupina = svislý sloupec.' },
        { t: 'mc', q: 'Kolik je v periodické tabulce period?', a: ['7', '8', '18', '10'], e: 'Periody 1 až 7.' },
        { t: 'mc', q: 'Co udává číslo periody?', a: ['Počet elektronových vrstev', 'Počet valenčních elektronů', 'Počet protonů', 'Počet neutronů'], e: 'Perioda značí počet elektronových vrstev atomu.' },
        { t: 'mc', q: 'Skupiny A (I.A – VIII.A) jsou:', a: ['hlavní skupiny, nepřechodné prvky', 'vedlejší skupiny, přechodné prvky', 'vnitřně přechodné prvky', 'jen kovy'], e: 'A = hlavní (nepřechodné prvky), B = vedlejší (přechodné prvky).' },
        { t: 'mc', q: 'Skupiny B (I.B – VIII.B) jsou:', a: ['vedlejší skupiny, přechodné prvky', 'hlavní skupiny, nepřechodné prvky', 'vzácné plyny', 'jen nekovy'], e: 'B = vedlejší skupiny = přechodné prvky.' },
        { t: 'mc', q: 'Poslední 2 řádky pod tabulkou (lanthanoidy a aktinoidy) jsou prvky:', a: ['vnitřně přechodné', 'nepřechodné', 'vzácné plyny', 'halogeny'], e: 'Lanthanoidy a aktinoidy jsou vnitřně přechodné prvky.' },
        { t: 'mc', q: 'Za které prvky jsou v dlouhé formě tabulky „posunuty“ dolní 2 řádky?', a: ['Za La a Ac (lanthan a aktinium)', 'Za H a He', 'Za Na a K', 'Za Fe a Cu'], e: 'Lanthanoidy patří za La, aktinoidy za Ac.' },
        { t: 'txt', q: 'Jak se nazývají prvky skupiny I.A (kromě vodíku)?', a: ['alkalické kovy', 'alkalicke kovy'], e: 'I.A = alkalické kovy.' },
        { t: 'txt', q: 'Jak se nazývají prvky skupiny II.A?', a: ['kovy alkalických zemin', 'kovy alkalickych zemin'], e: 'II.A = kovy alkalických zemin.' },
        { t: 'mc', q: 'Halogeny jsou ve skupině:', a: ['VII.A', 'VI.A', 'VIII.A', 'I.A'], e: 'VI.A chalkogeny, VII.A halogeny, VIII.A vzácné plyny.' },
        { t: 'mc', q: 'Chalkogeny jsou ve skupině:', a: ['VI.A', 'VII.A', 'II.A', 'VIII.A'], e: 'VI.A = chalkogeny.' },
        { t: 'mc', q: 'Vzácné plyny jsou ve skupině:', a: ['VIII.A', 'VII.A', 'VIII.B', 'I.A'], e: 'VIII.A = vzácné plyny.' },
        { t: 'mc', q: 'Jakou část prvků tvoří kovy?', a: ['Asi 2/3', 'Asi 1/3', 'Polovinu', 'Asi 1/10'], e: 'Kovy asi 2/3, nekovy asi 1/3, na hranici mezi nimi jsou polokovy.' },
        { t: 'txt', q: 'Jak se nazývají prvky na hranici mezi kovy a nekovy?', a: ['polokovy'], e: 'Polokovy leží na „schodech“ mezi kovy a nekovy.' },
        { t: 'mc', q: 'Na čem závisí počet valenčních elektronů prvku (v hlavních skupinách)?', a: ['Na čísle skupiny', 'Na čísle periody', 'Na hmotnosti prvku', 'Na počtu neutronů'], e: 'Například prvek ze skupiny VI.A má 6 valenčních elektronů.' },
        { t: 'mc', q: 'Který prvek je výjimkou: je ve skupině VIII.A, ale nemá 8 valenčních elektronů?', a: ['Helium (má jen 2)', 'Neon (má jen 4)', 'Vodík (má 0)', 'Argon (má 10)'], e: 'Helium má pouze 2 elektrony, a proto nemůže mít 8 valenčních elektronů.' },
        { t: 'num', gen: () => { const k = r(1, 7), el = { 1: 'sodík (Na)', 2: 'hořčík (Mg)', 3: 'hliník (Al)', 4: 'uhlík (C)', 5: 'dusík (N)', 6: 'kyslík (O)', 7: 'chlor (Cl)' }[k], gr = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][k - 1]; return { q: `Prvek ${el} je ve skupině ${gr}.A. Kolik má valenčních elektronů?`, a: k, unit: '', e: `V hlavních skupinách: číslo skupiny = počet valenčních elektronů → ${k}.` }; } },

        /* ---------- Chemická vazba ---------- */
        { t: 'mc', q: 'Co je chemická vazba?', a: ['Interakce, která k sobě navzájem poutá atomy prvků v molekule', 'Síla, kterou Země přitahuje tělesa', 'Spojení dvou molekul vody ledem', 'Pohyb elektronů v drátu'], e: 'Vazbu zprostředkovávají valenční elektrony.' },
        { t: 'mc', q: 'Které elektrony zprostředkovávají chemickou vazbu?', a: ['Valenční', 'Elektrony nejblíže jádru', 'Volné elektrony ve vzduchu', 'Žádné, vazbu tvoří protony'], e: 'Valenční elektrony (z poslední vrstvy) určují charakter vazby.' },
        { t: 'mc', q: 'Co se stane s energií při vzniku vazby?', a: ['Energie soustavy se sníží, uvolní se vazebná energie', 'Energie soustavy se zvýší', 'Energie se nezmění', 'Musí se dodat disociační energie'], e: 'Při vzniku vazby se uvolňuje vazebná energie; k rozštěpení je naopak třeba dodat disociační energii.' },
        { t: 'txt', q: 'Jak se nazývá energie, kterou je nutné dodat k rozštěpení vazby?', a: ['disociační', 'disociační energie', 'disociacni energie'], e: 'Rozštěpení vazby = dodat disociační energii.' },
        { t: 'mc', q: 'Co je předpokladem vzniku vazby?', a: ['Dostatečné přiblížení atomů a vhodný počet elektronů', 'Vysoká teplota a tlak', 'Atomy musí být stejného prvku', 'Atomy musí být kovy'], e: 'Předpoklady: dostatečné přiblížení atomů a vhodný počet (valenčních elektronů).' },
        { t: 'mc', q: 'Jak vzniká molekula vodíku H₂?', a: ['Dva atomy vodíku sdílejí 1 elektronový pár (H–H)', 'Dva atomy vodíku sdílejí 2 elektronové páry', 'Jeden atom předá druhému elektron', 'Atomy se spojí jádry'], e: 'H–H: jednoduchá vazba = jeden sdílený elektronový pár.' },
        { t: 'mc', q: 'Co je elektronový pár?', a: ['Dvojice elektronů ve stejném orbitalu s opačným spinem', 'Dvojice elektronů se stejným spinem v různých atomech', 'Elektron a proton', 'Dva atomy v molekule'], e: 'Elektronový pár = 2 elektrony ve stejném atomovém nebo molekulovém orbitalu, opačný spin.' },
        { t: 'mc', q: 'Kolik elektronových párů sdílí jednoduchá vazba?', a: ['1', '2', '3', '0'], e: 'Jednoduchá 1, dvojná 2, trojná 3 páry.' },
        { t: 'mc', q: 'Kolik elektronových párů sdílí trojná vazba?', a: ['3', '2', '6', '1'], e: 'Trojná vazba = 3 sdílené páry.' },
        { t: 'mc', q: 'Co se děje s rostoucí násobností vazby?', a: ['Délka vazby klesá a pevnost roste', 'Délka roste a pevnost klesá', 'Délka i pevnost rostou', 'Nic se nemění'], e: 'Trojná vazba je kratší a pevnější než dvojná, ta než jednoduchá.' },
        { t: 'mc', q: 'Co udává vaznost atomu?', a: ['Kolik vazebných elektronových párů sdílí atom s jinými atomy', 'Kolik má atom protonů', 'Kolik má atom elektronových vrstev', 'Jak těžký je atom'], e: 'Vaznost = počet sdílených vazebných elektronových párů.' },
        { t: 'mc', q: 'Která z těchto NENÍ druh chemické vazby podle obecného dělení?', a: ['Gravitační vazba', 'Kovalentní vazba', 'Iontová vazba', 'Kovová vazba'], e: 'Dělení: kovalentní, koordinačně-kovalentní, iontová, kovová a slabé vazebné interakce.' },
        { t: 'txt', q: 'Doplň příklad slabých vazebných interakcí: Van der …', a: ['Waalsovy síly', 'Waalsovy', 'waals', 'waalsovy sily'], e: 'Van der Waalsovy síly jsou slabé vazebné interakce.' },
        { t: 'mc', q: 'Jak vzniká kovalentní vazba?', a: ['Sdílením jednoho nebo více elektronových párů mezi atomy', 'Přitahováním opačně nabitých iontů', 'Delokalizací elektronů v kovu', 'Jen přes Van der Waalsovy síly'], e: 'Kovalentní = sdílení elektronových párů.' },
        { t: 'mc', q: 'V koordinačně-kovalentní vazbě donor…', a: ['poskytuje volný elektronový pár', 'přijímá elektronový pár', 'ztrácí proton', 'nemá žádné elektrony'], e: 'Donor dává volný elektronový pár, akceptor ho přijímá.' },
        { t: 'txt', q: 'Jak se nazývá atom, který v koordinačně-kovalentní vazbě elektronový pár přijímá?', a: ['akceptor'], e: 'Donor poskytuje, akceptor přijímá.' },
        { t: 'mc', q: 'Čím je zvláštní koordinačně-kovalentní vazba?', a: ['Oba vazebné elektrony pocházejí od jednoho atomu', 'Nemá žádné vazebné elektrony', 'Vzniká jen mezi kovy', 'Elektrony jsou delokalizované'], e: 'Celý pár dává donor.' },
        { t: 'mc', q: 'Co je podstatou iontové vazby?', a: ['Elektrostatická přitažlivost opačně nabitých iontů', 'Sdílení elektronového páru', 'Delokalizované elektrony', 'Van der Waalsovy síly'], e: 'Iontová vazba = přitahování kationtu a aniontu.' },
        { t: 'mc', q: 'Co platí pro kovovou vazbu?', a: ['Valenční elektrony jsou delokalizované, nepatří jedné dvojici atomů', 'Elektrony jsou pevně mezi dvěma atomy', 'Vzniká jen mezi nekovy', 'Je to slabá interakce'], e: 'Delokalizované elektrony vysvětlují i vlastnosti kovů.' },
        { t: 'mc', q: 'Jaké vlastnosti mají kovy díky kovové vazbě?', a: ['Vedou elektrický proud a teplo, jsou kujné a tažné', 'Nevedou proud, jsou křehké', 'Jsou vždy plynné', 'Rozpouští se ve vodě'], e: 'Kovy dobře vedou proud a teplo, jsou kujné a tažné.' },

        /* ---------- Elektronegativita ---------- */
        { t: 'mc', q: 'Co vyjadřuje elektronegativita (X)?', a: ['Schopnost atomu přitahovat vazebný elektronový pár', 'Počet elektronů v atomu', 'Náboj jádra', 'Hmotnost atomu'], e: 'Je ovlivněna protonovým číslem a vzdáleností valenčních elektronů od jádra.' },
        { t: 'mc', q: 'Čím je ovlivněna elektronegativita atomu?', a: ['Protonovým číslem a vzdáleností valenčních elektronů od jádra', 'Jen počtem neutronů', 'Teplotou', 'Barvou prvku'], e: 'Atomové (protonové) číslo + vzdálenost valenčních elektronů od jádra.' },
        { t: 'mc', q: 'Jak se mění elektronegativita v periodě?', a: ['Obecně roste zleva doprava', 'Obecně klesá zleva doprava', 'Nemění se', 'Roste shora dolů'], e: 'V periodě roste zleva doprava, ve skupině klesá shora dolů.' },
        { t: 'mc', q: 'Jak se mění elektronegativita ve skupině?', a: ['Obecně klesá shora dolů', 'Obecně roste shora dolů', 'Nemění se', 'Roste zleva doprava'], e: 'Ve skupině klesá shora dolů (valenční elektrony jsou dál od jádra).' },
        { t: 'mc', q: 'Jak se počítá rozdíl elektronegativit?', a: ['ΔX = |X(A) − X(B)|', 'ΔX = X(A) + X(B)', 'ΔX = X(A) · X(B)', 'ΔX = X(A) / X(B)'], e: 'Absolutní hodnota rozdílu, výsledek je vždy kladný nebo 0.' },
        { t: 'mc', q: 'Proč je důležitý rozdíl elektronegativit?', a: ['Podle něj rozlišujeme polaritu chemické vazby', 'Udává hmotnost molekuly', 'Udává počet vazeb', 'Udává teplotu tání'], e: 'Rozdíl má větší praktický význam než samotná hodnota: určuje polaritu vazby.' },
        { t: 'mc', q: 'Nepolární vazba má rozdíl elektronegativit:', a: ['ΔX < 0,4', '0,4 < ΔX < 1,7', 'ΔX > 1,7', 'ΔX = 1,7 přesně'], e: 'Nepolární < 0,4 < polární < 1,7 < iontová.' },
        { t: 'mc', q: 'Polární vazba má rozdíl elektronegativit:', a: ['0,4 < ΔX < 1,7', 'ΔX < 0,4', 'ΔX > 1,7', 'ΔX = 0'], e: 'Polární: mezi 0,4 a 1,7.' },
        { t: 'mc', q: 'Iontová vazba má rozdíl elektronegativit:', a: ['ΔX > 1,7', 'ΔX < 0,4', '0,4 < ΔX < 1,7', 'ΔX = 0'], e: 'Iontová: větší než 1,7.' },
        { t: 'num', gen: () => { const [A, B] = pair(false); const d = Math.abs(A[1] - B[1]); return { q: `Vypočítej rozdíl elektronegativit vazby ${A[0]}–${B[0]}. X(${A[0]}) = ${cz(A[1])}, X(${B[0]}) = ${cz(B[1])}.`, a: d, unit: '', e: `ΔX = |${cz(A[1])} − ${cz(B[1])}| = ${cz(d)}.` }; } },
        { t: 'mc', gen: () => { const [A, B] = pair(true); const d = Math.abs(A[1] - B[1]), k = kind(d), all = ['Nepolární', 'Polární', 'Iontová']; return { q: `Jaký typ vazby je ${A[0]}–${B[0]}? X(${A[0]}) = ${cz(A[1])}, X(${B[0]}) = ${cz(B[1])}.`, a: [k, ...all.filter(x => x !== k)], e: `ΔX = |${cz(A[1])} − ${cz(B[1])}| = ${cz(d)} → ${k.toLowerCase()} vazba (nepolární < 0,4 < polární < 1,7 < iontová).` }; } },
        { t: 'mc', gen: () => { const [A, B] = pair(true); const d = Math.abs(A[1] - B[1]), k = kind(d), all = ['Nepolární', 'Polární', 'Iontová']; return { q: `Jaký typ vazby je ${A[0]}–${B[0]}? X(${A[0]}) = ${cz(A[1])}, X(${B[0]}) = ${cz(B[1])}.`, a: [k, ...all.filter(x => x !== k)], e: `ΔX = |${cz(A[1])} − ${cz(B[1])}| = ${cz(d)} → ${k.toLowerCase()} vazba.` }; } },
        { t: 'mc', q: 'Vazba Cl–Cl (dva stejné atomy) je:', a: ['Nepolární, ΔX = 0', 'Polární', 'Iontová', 'Kovová'], e: 'Stejné atomy mají stejnou elektronegativitu → ΔX = 0 → nepolární.' },
        { t: 'mc', q: 'Vazba v NaCl (X(Na) = 0,94, X(Cl) = 3,16) je:', a: ['Iontová, ΔX = 2,22', 'Polární, ΔX = 2,22', 'Nepolární, ΔX = 0,22', 'Iontová, ΔX = 4,1'], e: '|0,94 − 3,16| = 2,22 > 1,7 → iontová.' }
      ]
    }
  ];

  // elektronegativity podle tabulky (img/elektronegativita.png); v sešitě je Na 0,94, v tabulce 0,93
  const EN = [['H', 2.2], ['Li', 0.98], ['C', 2.55], ['N', 3.04], ['O', 3.44], ['F', 3.98], ['Na', 0.93], ['Mg', 1.31], ['Al', 1.61], ['S', 2.58], ['Cl', 3.16], ['K', 0.82], ['Ca', 1.0], ['Br', 2.96], ['I', 2.66]];
  const kind = d => d < 0.4 ? 'Nepolární' : d < 1.7 ? 'Polární' : 'Iontová';
  // a random pair of atoms; never right on a boundary (0,4 / 1,7), where the answer would be unclear
  function pair(allowSame) {
    for (;;) {
      const A = EN[r(0, EN.length - 1)], B = allowSame && Math.random() < 0.12 ? A : EN[r(0, EN.length - 1)];
      if (A === B && !allowSame) continue;
      const d = Math.abs(A[1] - B[1]);
      if (Math.abs(d - 0.4) < 0.04 || Math.abs(d - 1.7) < 0.04) continue;
      return [A, B];
    }
  }
})();
