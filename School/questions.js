/* =====================================================================
   OTÁZKY pro stránku Škola. Každá sada = jeden test.
   Typy otázek:
     { t: 'mc',  q: 'otázka', a: ['SPRÁVNÁ', 'špatná', 'špatná', ...], e: 'vysvětlení' }   (správná je vždy první, stránka je zamíchá)
     { t: 'txt', q: 'otázka', a: ['odpověď', 'jiná přijatelná odpověď'], e: '...' }      (nezáleží na velkých písmenech ani na háčcích)
     { t: 'num', gen: () => ({ q, a: číslo, unit: 'N', e }) }                            (příklad, pokaždé s jinými čísly)
     { t: 'txt', gen: () => ({ q, a: [...], e }) }                                       (psaná odpověď, pokaždé jiná)
     { t: 'tab', gen: () => ({ q, head: [...], rows: [[...]], side, e }) }               (tabulka k doplnění: buňka { a: '1' } = políčko)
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
    },
    {
      id: 'dejepis-lucemburkove',
      subject: 'Dějepis',
      title: 'Lucemburkové a husitství',
      note: 'Od Jana Lucemburského po Jiřího z Poděbrad. Psané odpovědi můžeš psát bez háčků a čárek.',
      questions: [
        /* ---------- Lucemburkové ---------- */
        { t: 'mc', q: 'Kdo byl první Lucemburk na českém trůně?', a: ['Jan Lucemburský', 'Karel IV.', 'Václav IV.', 'Zikmund'], e: 'Jan Lucemburský se stal českým králem v roce 1310.' },
        { t: 'mc', q: 'Jakou přezdívku měl Jan Lucemburský?', a: ['Král cizinec', 'Otec vlasti', 'Král železný a zlatý', 'Husitský král'], e: 'Jan byl „král cizinec“, v Čechách skoro nepobýval.' },
        { t: 'txt', q: 'V jakém roce se Jan Lucemburský stal českým králem?', a: ['1310'], e: '1310.' },
        { t: 'mc', q: 'Kdo byla manželka Jana Lucemburského?', a: ['Eliška Přemyslovna', 'Eliška Rejčka', 'Anna Falcká', 'Kunhuta Uherská'], e: 'Eliška Přemyslovna, dcera Václava II.' },
        { t: 'mc', q: 'Kde padl Jan Lucemburský?', a: ['V bitvě u Kresčaku', 'V bitvě u Lipan', 'V bitvě na Vítkově', 'V bitvě u Domažlic'], e: 'Jan padl v roce 1346 v bitvě u Kresčaku.' },
        { t: 'txt', q: 'V jakém roce padl Jan Lucemburský u Kresčaku?', a: ['1346'], e: '1346, a vládu po něm převzal Karel IV.' },
        { t: 'mc', q: 'Jakou přezdívku měl Karel IV.?', a: ['Otec vlasti', 'Král cizinec', 'Král dvojího lidu', 'Slepý král'], e: 'Karel IV. = Otec vlasti.' },
        { t: 'mc', q: 'Kdy vládl Karel IV.?', a: ['1346–1378', '1310–1346', '1378–1419', '1458–1471'], e: 'Karel IV. vládl 1346–1378.' },
        { t: 'mc', q: 'Na co povýšil Karel IV. pražské biskupství?', a: ['Na arcibiskupství', 'Na papežství', 'Na klášter', 'Na univerzitu'], e: 'Pražské biskupství bylo povýšeno na arcibiskupství.' },
        { t: 'mc', q: 'Jakou korunu nechal Karel IV. vyrobit?', a: ['Svatováclavskou', 'Svatoštěpánskou', 'Rudolfinskou', 'Jagellonskou'], e: 'Novou Svatováclavskou korunu.' },
        { t: 'txt', q: 'V jakém roce založil Karel IV. univerzitu v Praze?', a: ['1348'], e: '1348.' },
        { t: 'mc', q: 'Která část Prahy vznikla za Karla IV.?', a: ['Nové Město pražské', 'Staré Město', 'Malá Strana', 'Vyšehrad'], e: 'Karel založil Nové Město pražské (a rozšířil Hradčany).' },
        { t: 'mc', q: 'Které město založil Karel IV.?', a: ['Karlovy Vary', 'Tábor', 'Hradec Králové', 'Jihlavu'], e: 'Karlovy Vary.' },
        { t: 'mc', q: 'Jak se dnes jmenuje Kamenný most, který dal postavit Karel IV.?', a: ['Karlův most', 'Mánesův most', 'Juditin most', 'Most legií'], e: 'Kamenný most = dnešní Karlův most.' },
        { t: 'mc', q: 'Co byla Hladová zeď?', a: ['Obranná zeď, při jejíž stavbě lidé v hospodářské krizi dostali práci a peníze na jídlo', 'Zeď kolem hladomorny na Karlštejně', 'Hradba, za kterou se schovávali husité', 'Zeď, u které se rozdávalo jídlo chudým zdarma'], e: 'Obranná zeď; stavba dala lidem práci a peníze na jídlo v době krize.' },
        { t: 'mc', q: 'Co dal postavit Karel IV.?', a: ['Hrad Karlštejn', 'Město Tábor', 'Betlémskou kapli', 'Hrad Kotnov u Tábora'], e: 'Karlštejn (místo pro korunovační klenoty).' },
        { t: 'mc', q: 'Kdo vládl po Karlu IV.?', a: ['Václav IV.', 'Jan Lucemburský', 'Jiří z Poděbrad', 'Prokop Holý'], e: 'Syn Václav IV.' },
        { t: 'mc', q: 'Jak se za Václava IV. vyvíjelo hospodářství?', a: ['Zhoršovalo se', 'Velmi se zlepšilo', 'Nezměnilo se', 'Začala se stavět Hladová zeď'], e: 'Za Václava IV. se hospodářství zhoršovalo.' },
        { t: 'mc', q: 'Proč se Václav IV. přel s pražským arcibiskupem?', a: ['Arcibiskup chtěl větší moc církve v politice, Václav nesouhlasil', 'Arcibiskup chtěl zrušit univerzitu', 'Václav chtěl, aby se stal arcibiskupem Jan Hus', 'Arcibiskup podporoval Zikmunda jako krále'], e: 'Arcibiskup chtěl víc moci církve v politice.' },
        { t: 'mc', q: 'Koho nechal Václav IV. umučit a jeho tělo hodit do Vltavy?', a: ['Jana z Pomuku', 'Jana Husa', 'Jana Želivského', 'Jana Žižku'], e: 'Jan z Pomuku (Jan Nepomucký).' },
        { t: 'mc', q: 'Co chtěla šlechta po Václavovi IV.?', a: ['Větší moc; dokonce krále dvakrát zajala', 'Aby založil univerzitu', 'Aby vyhlásil křížovou výpravu', 'Aby se vzdal trůnu ve prospěch Husa'], e: 'Šlechta chtěla víc moci a Václava IV. dvakrát zajala.' },
        { t: 'txt', q: 'Kolikrát šlechta zajala Václava IV.?', a: ['2', 'dvakrat', '2x', '2krat'], e: 'Dvakrát.' },
        { t: 'mc', q: 'Co bylo papežské schizma?', a: ['Rozkol, kdy byli najednou dva papežové', 'Zákaz bohoslužeb v Praze', 'Prohlášení člověka za kacíře', 'Sjezd církve v Kostnici'], e: 'Schizma = rozkol církve, dva papežové najednou.' },
        /* ---------- Reformní hnutí, Jan Hus ---------- */
        { t: 'mc', q: 'Co je reformní hnutí?', a: ['Kritika nešvarů v církvi a snaha je napravit', 'Snaha zrušit církev', 'Válka proti křižákům', 'Hnutí za větší moc šlechty'], e: 'Reformní hnutí kritizovalo nešvary v církvi a chtělo je napravit.' },
        { t: 'mc', q: 'Kde kázal Jan Hus?', a: ['V Betlémské kapli', 'V chrámu sv. Víta', 'Na Karlštejně', 'V Kostnici'], e: 'Betlémská kaple v Praze.' },
        { t: 'mc', q: 'Co změnil Dekret kutnohorský?', a: ['Poměr hlasů na pražské univerzitě na 3 : 1 ve prospěch Čechů', 'Povolil přijímání pod obojí', 'Zakázal Husovi kázat', 'Uznal Zikmunda králem'], e: 'Češi dostali na univerzitě 3 hlasy, cizinci 1.' },
        { t: 'txt', q: 'V jakém roce byl vydán Dekret kutnohorský?', a: ['1409'], e: '1409.' },
        { t: 'mc', q: 'Jaký poměr hlasů na univerzitě zavedl Dekret kutnohorský?', a: ['3 : 1 pro Čechy', '1 : 3 pro Čechy', '1 : 1', '2 : 1 pro cizince'], e: '3 : 1 ve prospěch Čechů.' },
        { t: 'mc', q: 'Co pro Husa znamenala klatba?', a: ['Byl prohlášen za kacíře a nesměl kázat (ale neuposlechl)', 'Bohoslužby v Praze by se zrušily', 'Byl upálen', 'Musel odejít z univerzity do Kostnice'], e: 'Klatba: kacíř, zákaz kázání. Hus neuposlechl.' },
        { t: 'mc', q: 'Co byl interdikt?', a: ['Zákaz bohoslužeb v Praze, pokud bude Hus dál kázat', 'Prohlášení Husa za kacíře', 'Dohoda husitů se Zikmundem', 'Vyhození konšelů z oken'], e: 'Interdikt = zrušení bohoslužeb v Praze. Hus proto odešel.' },
        { t: 'mc', q: 'Co udělal Hus kvůli interdiktu?', a: ['Odešel z Prahy a kázal pod širým nebem', 'Odvolal své učení', 'Odjel do Říma za papežem', 'Přestal kázat úplně'], e: 'Odešel z Prahy a kázal pod širým nebem.' },
        { t: 'mc', q: 'Proč jel Hus na koncil do Kostnice?', a: ['Byl pozván, aby obhájil své názory', 'Chtěl tam být zvolen papežem', 'Jel korunovat Zikmunda', 'Jel podepsat kompaktáta'], e: 'Měl tam obhájit své názory.' },
        { t: 'mc', q: 'Co se stalo s Husem v Kostnici?', a: ['Byl zatčen, uvězněn a upálen, protože své učení neodvolal', 'Učení odvolal a vrátil se do Prahy', 'Utekl a skrýval se na Táboře', 'Byl zvolen arcibiskupem'], e: 'Neodvolal, proto byl upálen.' },
        { t: 'mc', q: 'Kdy byl upálen Jan Hus?', a: ['6. 7. 1415', '6. 7. 1419', '11. 10. 1424', '30. 7. 1409'], e: '6. července 1415 v Kostnici.' },
        /* ---------- Husitská revoluce ---------- */
        { t: 'mc', q: 'Jak se jinak říkalo husitům?', a: ['Kališníci (utrakvisté)', 'Křižáci', 'Lucemburkové', 'Jagellonci'], e: 'Husité = kališníci = utrakvisté (přijímání pod obojí).' },
        { t: 'mc', q: 'Čím byli husité typičtí v bohoslužbě?', a: ['Přijímáním pod obojí (i z kalicha)', 'Bohoslužbou jen v latině', 'Uctíváním dvou papežů', 'Zákazem kázání'], e: 'Přijímání pod obojí, odtud kalich jako symbol.' },
        { t: 'txt', q: 'V jakém roce byla první pražská defenestrace?', a: ['1419'], e: '1419, tím začala husitská revoluce.' },
        { t: 'mc', q: 'Co se stalo při první pražské defenestraci?', a: ['Konšelé, kteří byli proti husitům, byli vyhozeni z oken radnice', 'Hus byl upálen', 'Zikmund byl korunován', 'Husité byli poraženi u Lipan'], e: 'Úředníci (konšelé) proti husitům byli vyhozeni z oken; začala revoluce.' },
        { t: 'mc', q: 'Kdo vedl první pražskou defenestraci?', a: ['Jan Želivský', 'Jan Žižka', 'Prokop Holý', 'Jan Hus'], e: 'Jan Želivský.' },
        { t: 'mc', q: 'Co se stalo s Václavem IV. po defenestraci?', a: ['Zemřel na mrtvici', 'Byl vyhozen z okna', 'Utekl do Uher', 'Vedl křížovou výpravu'], e: 'Václav IV. dostal mrtvici a zemřel.' },
        { t: 'mc', q: 'Kde bylo centrum táboritů?', a: ['Tábor', 'Hradec Králové', 'Praha', 'Jihlava'], e: 'Táboři: Tábor; Orebité: Hradec Králové; Pražané: Praha.' },
        { t: 'mc', q: 'Kde bylo centrum orebitů?', a: ['Hradec Králové', 'Tábor', 'Praha', 'Čáslav'], e: 'Orebité: Hradec Králové.' },
        { t: 'mc', q: 'Jak si říkali orebité po smrti Jana Žižky?', a: ['Sirotci', 'Táboři', 'Pražané', 'Kališníci'], e: 'Sirotci, protože „osiřeli“ po Žižkovi.' },
        { t: 'mc', q: 'Co byly Čtyři pražské artikuly?', a: ['Program (cíle) husitů', 'Zákony Karla IV.', 'Dohoda husitů se Zikmundem', 'Čtyři husitské bitvy'], e: 'Čtyři pražské artikuly = cíle husitů.' },
        { t: 'mc', q: 'Který bod patří do Čtyř pražských artikulů?', a: ['Svobodné kázání slova Božího', 'Zrušení šlechty', 'Volba krále celým lidem', 'Povinná vojenská služba pro všechny'], e: 'Artikuly: kalich, trestání smrtelných hříchů, kněží bez světské moci a majetku, svobodné kázání.' },
        { t: 'mc', q: 'Který bod patří do Čtyř pražských artikulů?', a: ['Kněží nesmějí mít světskou moc ani majetek (mají žít v chudobě)', 'Univerzita bude jen pro Čechy', 'Král musí být Čech', 'Bohoslužby jen v latině'], e: 'Artikuly: kalich, trestání smrtelných hříchů, kněží bez majetku, svobodné kázání.' },
        { t: 'mc', q: 'Který bod patří do Čtyř pražských artikulů?', a: ['Trestat smrtelné hříchy bez výjimky (u všech stejně)', 'Zrušit všechny kláštery', 'Zakázat přijímání z kalicha', 'Uznat Zikmunda králem'], e: 'Artikuly: kalich, trestání smrtelných hříchů, kněží bez majetku, svobodné kázání.' },
        { t: 'mc', q: 'Kdo vyhlásil křížovou výpravu proti husitům?', a: ['Papež', 'Zikmund', 'Jan Želivský', 'Václav IV.'], e: 'Papež; křižáky vedl Zikmund.' },
        { t: 'mc', q: 'Kdo vedl křižáky proti husitům?', a: ['Zikmund, bratr Václava IV.', 'Matyáš Korvín', 'Jan Lucemburský', 'Prokop Holý'], e: 'Zikmund Lucemburský.' },
        { t: 'mc', q: 'Kdo vedl husity proti první křížové výpravě?', a: ['Jan Žižka', 'Prokop Holý', 'Jan Hus', 'Jiří z Poděbrad'], e: 'Jan Žižka.' },
        { t: 'mc', q: 'Jak dopadla bitva na Vítkově?', a: ['Vyhráli husité, ale Zikmund se přesto nechal korunovat', 'Vyhrál Zikmund a husitství skončilo', 'Padl v ní Jan Žižka', 'Skončila uzavřením kompaktát'], e: 'První bitva husitských válek (1420); husité vyhráli.' },
        { t: 'txt', q: 'V jakém roce byla bitva na Vítkově?', a: ['1420'], e: '1420, první bitva husitských válek.' },
        { t: 'mc', q: 'Co rozhodl sněm v Čáslavi (1421)?', a: ['Neuznal Zikmundovu korunovaci a zvolil prozatímní zemskou vládu', 'Zvolil králem Jiřího z Poděbrad', 'Uznal Zikmunda králem', 'Vyhlásil křížovou výpravu'], e: 'Čáslavský sněm neuznal korunovaci a zvolil prozatímní vládu.' },
        { t: 'mc', q: 'Kdy a kde zemřel Jan Žižka?', a: ['11. 10. 1424 u Přibyslavi', '6. 7. 1415 v Kostnici', '1434 u Lipan', '1420 na Vítkově'], e: 'Při tažení na Moravu, 11. 10. 1424 u Přibyslavi.' },
        { t: 'mc', q: 'Kdo převzal vedení husitů po Žižkově smrti?', a: ['Prokop Holý', 'Jan Želivský', 'Zikmund', 'Jiří z Poděbrad'], e: 'Prokop Holý.' },
        { t: 'mc', q: 'Co byly spanilé jízdy?', a: ['Výpravy husitů do sousedních zemí pod vedením Prokopa Holého', 'Korunovační průvody Karla IV.', 'Křížové výpravy proti husitům', 'Cesty Husa na venkov'], e: 'Spanilé jízdy vedl Prokop Holý.' },
        { t: 'mc', q: 'Proč husité podnikali spanilé jízdy?', a: ['Šířit husitské myšlenky, získat spojence a peníze na další boje', 'Najít nového papeže', 'Získat českou korunu', 'Utéct před Zikmundem'], e: 'Šíření myšlenek, spojenci, peníze.' },
        { t: 'mc', gen: () => { const win = ['Ústí nad Labem', 'Tachov', 'Domažlice'][r(0, 2)]; return { q: 'Kde vyhráli husité pod vedením Prokopa Holého?', a: [win, ...shuf(['Lipany', 'Kresčak', 'Bílá hora', 'Moravské pole']).slice(0, 3)], e: 'Prokop Holý vyhrál u Ústí nad Labem, Tachova a Domažlic.' }; } },
        { t: 'mc', q: 'Co chtěl Prokop Holý na Basilejském koncilu?', a: ['Aby Čtyři pražské artikuly přijali jako společný program všech křesťanů', 'Aby byl zvolen papežem', 'Aby byl Hus prohlášen za svatého', 'Aby byl králem Jiří z Poděbrad'], e: 'Neuspěl, odešel a koncil jednal dál bez něj.' },
        { t: 'mc', q: 'Kdo proti sobě bojoval u Lipan?', a: ['Radikální husité proti Pražanům spojeným s katolíky', 'Husité proti Zikmundovým křižákům', 'Táboři proti orebitům', 'Jiří z Poděbrad proti Matyáši Korvínovi'], e: 'Umírnění (Pražané + katolíci) porazili radikály.' },
        { t: 'mc', q: 'Jak dopadla bitva u Lipan?', a: ['Vyhráli umírnění a porazili Prokopa Holého', 'Vyhrál Prokop Holý', 'Vyhrál Jan Žižka', 'Skončila nerozhodně'], e: 'U Lipan byl poražen Prokop Holý.' },
        { t: 'txt', q: 'V jakém roce byla bitva u Lipan?', a: ['1434'], e: '1434.' },
        { t: 'mc', q: 'Co byla Basilejská kompaktáta?', a: ['Dohoda husitů se Zikmundem', 'Program husitů', 'Rozkol v církvi', 'Zákon o univerzitě'], e: 'Kompaktáta = dohoda husitů se Zikmundem (1436, Jihlava).' },
        { t: 'mc', q: 'Kde a kdy byla vyhlášena Basilejská kompaktáta?', a: ['V Jihlavě, 1436', 'V Basileji, 1434', 'V Kostnici, 1415', 'V Čáslavi, 1421'], e: '1436 v Jihlavě.' },
        { t: 'mc', q: 'Co povolovala Basilejská kompaktáta?', a: ['Přijímání z kalicha, ale nesmělo se dál šířit', 'Zrušení církve', 'Volbu Prokopa Holého králem', 'Spanilé jízdy'], e: 'Kalich povolen, ale nesměl se šířit; husité museli uznat Zikmunda králem.' },
        { t: 'mc', q: 'Co museli husité podle kompaktát udělat?', a: ['Uznat Zikmunda za krále', 'Odevzdat Tábor', 'Přestat přijímat z kalicha', 'Vydat Prokopa Holého'], e: 'Museli uznat Zikmunda králem.' },
        { t: 'mc', q: 'Kdo neuznal Basilejská kompaktáta?', a: ['Papež', 'Zikmund', 'Pražané', 'Čáslavský sněm'], e: 'Papež kompaktáta neuznal.' },
        { t: 'mc', q: 'Co znamená „království dvojího lidu“?', a: ['V Čechách žili katolíci i husité', 'Čechy měly dva krále', 'V Čechách žili Češi a Němci', 'Byli dva papežové'], e: 'Dvojí lid = katolíci a husité (kališníci).' },
        /* ---------- Jiří z Poděbrad ---------- */
        { t: 'txt', q: 'V jakém roce byl zvolen králem Jiří z Poděbrad?', a: ['1458'], e: '1458; byl to obratný politik.' },
        { t: 'mc', q: 'Jaký byl Jiří z Poděbrad?', a: ['Obratný politik', 'Král cizinec', 'Husitský vojevůdce', 'Kazatel z Betlémské kaple'], e: 'Obratný politik.' },
        { t: 'mc', q: 'Kdo vedl křížovou výpravu proti Jiřímu z Poděbrad?', a: ['Matyáš Korvín, uherský král', 'Zikmund', 'Prokop Holý', 'Karel IV.'], e: 'Výpravu vyhlásil papež, vedl ji Matyáš Korvín.' },
        { t: 'mc', q: 'Kdy zemřel Jiří z Poděbrad a kdo vládl po něm?', a: ['1471, pak Jagellonci', '1458, pak Lucemburkové', '1434, pak Zikmund', '1378, pak Václav IV.'], e: '1471 zemřel, boje skončily, nastoupili Jagellonci.' },
        /* ---------- Časová osa ---------- */
        { t: 'mc', gen: () => earlierQ() },
        { t: 'mc', gen: () => earlierQ() },
        { t: 'txt', gen: () => { const E = EVENTS[r(0, EVENTS.length - 1)]; return { q: `V jakém roce: ${E[0]}?`, a: [String(E[1])], e: `${E[1]}.` }; } }
      ]
    },
    {
      id: 'cit-funkce',
      subject: 'Číslicová technika',
      title: 'Funkce tří proměnných, Karnaughova mapa',
      note: 'Proměnné C, B, A; C je nejvyšší bit (číslo řádku = 4·C + 2·B + 1·A). C̄ znamená negaci C. Do tabulek piš 0 nebo 1, kurzor skočí sám dál. Kreslení schématu tu zkontrolovat nejde, to si procvič na papíře.',
      questions: [
        /* ---------- Tabulka ---------- */
        { t: 'txt', q: 'Kolik řádků má pravdivostní tabulka funkce tří proměnných?', a: ['8'], e: '2³ = 8 řádků (0 až 7).' },
        { t: 'txt', q: 'Kolik řádků má pravdivostní tabulka funkce čtyř proměnných?', a: ['16'], e: '2⁴ = 16.' },
        { t: 'mc', q: 'Kolik řádků má pravdivostní tabulka funkce n proměnných?', a: ['2ⁿ', 'n²', '2·n', 'n + 1'], e: 'Každá proměnná může být 0 nebo 1 → 2ⁿ kombinací.' },
        { t: 'mc', q: 'Jakou váhu má proměnná C v pořadí C B A?', a: ['4', '1', '2', '8'], e: 'C = 4, B = 2, A = 1.' },
        { t: 'num', gen: () => { const m = r(0, 7), [c, b, a] = bits(m); return { q: `Který řádek tabulky má C = ${c}, B = ${b}, A = ${a}?`, a: m, unit: '', e: `${c}·4 + ${b}·2 + ${a}·1 = ${m}.` }; } },
        { t: 'txt', gen: () => { const m = r(0, 7); return { q: `Napiš řádek ${m} jako hodnoty C B A (tři číslice, např. 101).`, a: [bin(m), bin(m).split('').join(' ')], e: `${m} = ${bits(m).map((x, i) => x + '·' + [4, 2, 1][i]).join(' + ')} → ${bin(m)}.` }; } },
        { t: 'tab', gen: () => { const S = randSet(2, 5); return { q: `Doplň sloupec f pro f = Σ(${S.join(', ')}).`, ...truthTab(S), e: `Jednička je v řádcích ${S.join(', ')}, jinde 0.` }; } },
        { t: 'tab', gen: () => exprTabQ(truthTab, 'Doplň sloupec f pro') },
        { t: 'tab', gen: () => exprTabQ(truthTab, 'Doplň sloupec f pro') },
        /* ---------- Mintermy, maxtermy ---------- */
        { t: 'mc', q: 'Co je minterm?', a: ['Součin (AND) všech proměnných; je roven 1 jen v jednom řádku', 'Součet (OR) všech proměnných; je roven 0 jen v jednom řádku', 'Nejmenší smyčka v Karnaughově mapě', 'Řádek, kde jsou všechny proměnné 0'], e: 'Minterm = součin, píšeme ho pro řádky, kde f = 1.' },
        { t: 'mc', q: 'Co je maxterm?', a: ['Součet (OR) všech proměnných; je roven 0 jen v jednom řádku', 'Součin (AND) všech proměnných; je roven 1 jen v jednom řádku', 'Největší smyčka v Karnaughově mapě', 'Řádek, kde jsou všechny proměnné 1'], e: 'Maxterm = součet, píšeme ho pro řádky, kde f = 0.' },
        { t: 'mc', q: 'Co znamená zápis f = Σ(…)?', a: ['Součet mintermů: vypíšeš řádky, kde f = 1', 'Součin maxtermů: vypíšeš řádky, kde f = 0', 'Součet všech proměnných', 'Počet jedniček ve funkci'], e: 'Σ = součtový tvar (řádky s jedničkou).' },
        { t: 'mc', q: 'Co znamená zápis f = Π(…)?', a: ['Součin maxtermů: vypíšeš řádky, kde f = 0', 'Součet mintermů: vypíšeš řádky, kde f = 1', 'Součin všech proměnných', 'Počet nul ve funkci'], e: 'Π = součinový tvar (řádky s nulou).' },
        { t: 'mc', q: 'V mintermu je proměnná negovaná (s pruhem), když:', a: ['má v tom řádku hodnotu 0', 'má v tom řádku hodnotu 1', 'je to proměnná C', 'nikdy'], e: 'Minterm má být 1 → proměnnou, která je 0, znegujeme. Např. řádek 6 = 110 → C·B·Ā.' },
        { t: 'mc', q: 'V maxtermu je proměnná negovaná (s pruhem), když:', a: ['má v tom řádku hodnotu 1', 'má v tom řádku hodnotu 0', 'je to proměnná A', 'vždy'], e: 'Maxterm má být 0 → proměnnou, která je 1, znegujeme. Např. řádek 5 = 101 → C̄ + B + Ā.' },
        { t: 'mc', gen: () => { const m = r(0, 7); return { q: `Jaký je minterm řádku ${m} (${bin(m)})?`, a: uniq(minterm(m), [maxterm(m), minterm(7 - m), minterm(m ^ 1), minterm(m ^ 4), minterm(m ^ 2)]), e: `${bin(m)}: proměnná s hodnotou 0 dostane pruh → ${minterm(m)}.` }; } },
        { t: 'mc', gen: () => { const m = r(0, 7); return { q: `Jaký je maxterm řádku ${m} (${bin(m)})?`, a: uniq(maxterm(m), [minterm(m), maxterm(7 - m), maxterm(m ^ 1), maxterm(m ^ 4), maxterm(m ^ 2)]), e: `${bin(m)}: proměnná s hodnotou 1 dostane pruh → ${maxterm(m)}.` }; } },
        { t: 'mc', gen: () => { const S = randSet(2, 6), P = comp(S); return { q: `f = Σ(${S.join(', ')}). Jak zní stejná funkce jako Π?`, a: uniq(`Π(${P.join(', ')})`, [`Π(${S.join(', ')})`, ...[1, 2, 3, 4, 5, 6].map(() => `Π(${flip(P).join(', ')})`)]), e: `Π obsahuje zbylé řádky (kde f = 0): ${P.join(', ')}.` }; } },
        { t: 'mc', gen: () => { const P = randSet(2, 6), S = comp(P); return { q: `f = Π(${P.join(', ')}). Jak zní stejná funkce jako Σ?`, a: uniq(`Σ(${S.join(', ')})`, [`Σ(${P.join(', ')})`, ...[1, 2, 3, 4, 5, 6].map(() => `Σ(${flip(S).join(', ')})`)]), e: `Σ obsahuje řádky, které v Π nejsou: ${S.join(', ')}.` }; } },
        { t: 'mc', gen: () => wordQ() },
        { t: 'mc', gen: () => wordQ() },
        /* ---------- Karnaughova mapa ---------- */
        { t: 'mc', q: 'Co je Karnaughova mapa?', a: ['Dvourozměrný obrázek pravdivostní tabulky; slouží ke zjednodušení logické funkce', 'Schéma zapojení hradel', 'Tabulka převodu čísel do dvojkové soustavy', 'Seznam všech maxtermů'], e: 'Mapa = 2D tabulka, ve které se dají snadno najít sousední jedničky.' },
        { t: 'mc', q: 'Které jedničky smí být v Karnaughově mapě v jedné smyčce?', a: ['Jen sousední vodorovně nebo svisle, ne úhlopříčně', 'Jakékoli, i úhlopříčně', 'Jen ty v jednom řádku', 'Jen ty v jednom sloupci'], e: 'Sousedé jen vodorovně a svisle.' },
        { t: 'mc', q: 'Kolik buněk může mít smyčka v Karnaughově mapě?', a: ['Mocninu 2: 1, 2, 4, 8 …', 'Jakýkoli počet', 'Jen sudý počet: 2, 4, 6, 8', 'Vždy přesně 2'], e: 'Velikost smyčky musí být mocnina 2.' },
        { t: 'mc', gen: () => ({ q: 'Která velikost smyčky NENÍ povolená?', a: [String([3, 5, 6, 7][r(0, 3)]), ...shuf(['1', '2', '4', '8']).slice(0, 3)], e: 'Povolené jsou jen mocniny 2: 1, 2, 4, 8.' }) },
        { t: 'mc', q: 'Sousedí v mapě levý a pravý okraj?', a: ['Ano, mapa je jako stočená do válce', 'Ne, nikdy', 'Jen v horním řádku', 'Jen když je smyčka o 8 buňkách'], e: 'Krajní sloupce se liší jen v jedné proměnné, takže sousedí. Např. Σ(0, 1, 3, 5, 7): smyčka 0–1 přes okraj → C̄·B̄.' },
        { t: 'mc', q: 'Jak jdou čísla buněk v mapě (C v řádcích, BA ve sloupcích 00, 10, 11, 01)?', a: ['0 2 3 1 / 4 6 7 5', '0 1 2 3 / 4 5 6 7', '0 2 1 3 / 4 6 5 7', '7 6 5 4 / 3 2 1 0'], e: 'Horní řádek C = 0: 0 2 3 1, dolní C = 1: 4 6 7 5.' },
        { t: 'mc', q: 'Proč sloupce mapy nejdou po sobě jako 00, 01, 10, 11?', a: ['Sousední buňky se smějí lišit jen v jedné proměnné', 'Aby se mapa dala snadno přečíst', 'Protože C je nejvyšší bit', 'Je to jen zvyk, na pořadí nezáleží'], e: 'Mezi 01 a 10 by se změnily dvě proměnné, tak by nebyly sousedy.' },
        { t: 'tab', gen: () => { const S = randSet(2, 5); return { q: `Zapiš f = Σ(${S.join(', ')}) do Karnaughovy mapy.`, ...kmapTab(S), e: 'Buňky jdou 0 2 3 1 (C = 0) a 4 6 7 5 (C = 1).' }; } },
        { t: 'tab', gen: () => { const S = randSet(2, 5); return { q: `Zapiš f = Σ(${S.join(', ')}) do Karnaughovy mapy.`, ...kmapTab(S), e: 'Buňky jdou 0 2 3 1 (C = 0) a 4 6 7 5 (C = 1).' }; } },
        { t: 'tab', gen: () => exprTabQ(kmapTab, 'Zapiš do Karnaughovy mapy') },
        { t: 'mc', gen: () => { const m = r(0, 7), n = Math.random() < 0.5 ? m ^ (1 << r(0, 2)) : (m + r(1, 7)) % 8, d = pop(m ^ n); return { q: `Smějí buňky ${Math.min(m, n)} a ${Math.max(m, n)} tvořit v mapě smyčku o dvou?`, a: d === 1 ? ['Ano', 'Ne'] : ['Ne', 'Ano'], e: `${bin(m)} a ${bin(n)} se liší ${d === 1 ? 'jen v 1 proměnné → jsou sousedé' : 'v ' + d + ' proměnných → nejsou sousedé'}.` }; } },
        { t: 'mc', gen: () => loopQ() },
        { t: 'mc', gen: () => loopQ() },
        /* ---------- Zjednodušení ---------- */
        { t: 'mc', q: 'Proč funkci zjednodušujeme mapou?', a: ['Aby bylo potřeba méně hradel: zapojení je levnější a jednodušší', 'Aby měla tabulka víc řádků', 'Aby funkce dávala jiné výsledky', 'Protože zápis Σ je špatně'], e: 'Nezjednodušené zapojení je „příliš drahé“.' },
        { t: 'mc', gen: () => simpQ() },
        { t: 'mc', gen: () => simpQ() },
        { t: 'mc', gen: () => simpQ() },
        { t: 'mc', gen: () => { const S = randSet(2, 5), ex = exprStr(simplify(S)); return { q: `f = ${ex}. Jak zní jako Σ?`, a: uniq(`Σ(${S.join(', ')})`, [`Σ(${comp(S).join(', ')})`, ...[1, 2, 3, 4, 5, 6].map(() => `Σ(${flip(S).join(', ')})`)]), e: `Rozepiš smyčky na buňky (nebo dosaď řádky): ${S.join(', ')}.` }; } },
        /* ---------- Zapojení a hradla ---------- */
        { t: 'mc', q: 'Jaký znak je v obdélníku hradla AND?', a: ['&', '≥1 (v sešitě 1)', '1 s kroužkem na výstupu', '=1'], e: 'AND = &.' },
        { t: 'mc', q: 'Jaký znak je v obdélníku hradla OR?', a: ['≥1 (v sešitě 1)', '&', '1 s kroužkem na výstupu', '=0'], e: 'OR = ≥1.' },
        { t: 'mc', q: 'Jak se kreslí invertor (NOT)?', a: ['Obdélník s 1 a kroužkem na výstupu', 'Obdélník s &', 'Obdélník s ≥1 bez kroužku', 'Jen čára s pruhem'], e: 'NOT = 1 s kroužkem (kroužek = negace).' },
        { t: 'num', gen: () => { const S = randSet(3, 5), neg = [0, 1, 2].filter(i => S.some(m => !bits(m)[i])).length; const Q = [['Kolik 3vstupových hradel AND potřebuješ', S.length], ['Kolik vstupů má hradlo OR', S.length], ['Kolik invertorů (NOT) potřebuješ', neg]][r(0, 2)]; return { q: `${Q[0]} pro NEzjednodušenou funkci f = Σ(${S.join(', ')})?`, a: Q[1], unit: '', e: `Každý minterm = jeden 3vstupový AND (${S.length}×), všechny jdou do jednoho OR s ${S.length} vstupy. NOT je potřeba pro každou proměnnou, která je někde s pruhem (${neg}×).` }; } },
        { t: 'num', gen: () => gatesQ() },
        { t: 'num', gen: () => gatesQ() },
        { t: 'num', gen: () => gatesQ() }
      ]
    },
    {
      id: 'matika-mocniny',
      archived: true, // starts in the archive (the new 3-part set below replaces it)
      subject: 'Matematika',
      title: 'Mocniny a odmocniny',
      note: 'Číselné exponenty jsou nahoře (a⁵, 2⁻³). Když je exponent písmeno nebo zlomek, je zapsaný a^(r+s) nebo a^(2/3). Když se ptám na exponent, napiš jen číslo (může být i záporné). Minus můžeš psát obyčejnou pomlčkou.',
      questions: [
        /* ---------- Pravidla ---------- */
        { t: 'mc', q: 'aʳ · aˢ = ?', a: ['a^(r+s)', 'a^(r·s)', 'a^(r−s)', '2a^(r+s)'], e: 'Stejný základ, násobení: základ opíšu, exponenty sečtu.' },
        { t: 'mc', q: 'aʳ : aˢ = ?', a: ['a^(r−s)', 'a^(r+s)', 'a^(r:s)', '1^(r−s)'], e: 'Dělení: základ opíšu, exponenty odečtu.' },
        { t: 'mc', q: '(aʳ)ˢ = ?', a: ['a^(r·s)', 'a^(r+s)', 'a^(rˢ)', 'aʳ · aˢ'], e: 'Mocnina mocniny: exponenty vynásobím. Např. (2²)³ = 2²·2²·2² = 2⁶.' },
        { t: 'mc', q: '(a · b)ⁿ = ?', a: ['aⁿ · bⁿ', 'a · bⁿ', 'aⁿ + bⁿ', '(a + b)ⁿ'], e: 'Umocním každého činitele: (2·3)² = 2²·3².' },
        { t: 'mc', q: '(a / b)ⁿ = ?', a: ['aⁿ / bⁿ', 'aⁿ / b', 'a / bⁿ', '(a − b)ⁿ'], e: 'Umocním čitatele i jmenovatele: (2/3)² = 2²/3².' },
        { t: 'mc', q: 'aⁿ : bⁿ = ?', a: ['(a / b)ⁿ', '(a − b)ⁿ', '(a / b)²ⁿ', 'aⁿ⁻ⁿ'], e: 'Stejný exponent: pⁿ : qⁿ = (p/q)ⁿ, např. 8⁴/4⁴ = (8/4)⁴ = 2⁴.' },
        { t: 'mc', q: 'a⁰ = ? (a ≠ 0)', a: ['1', '0', 'a', 'nelze'], e: 'Každé nenulové číslo na nultou je 1. Např. 2³/2³ = 2⁰ = 1.' },
        { t: 'mc', q: 'a⁻ⁿ = ?', a: ['1 / aⁿ', '−aⁿ', '−a / n', 'aⁿ / −1'], e: 'Záporný exponent = převrácená hodnota: 3⁻² = 1/3².' },
        { t: 'mc', q: '0⁰ = ?', a: ['Nelze (není definováno)', '1', '0', '∞'], e: '0⁰ nemá smysl.' },
        { t: 'mc', q: '1ⁿ = ?', a: ['1', 'n', '0', 'nelze'], e: 'Jednička na cokoli je 1.' },
        { t: 'mc', q: '0ⁿ = ? (n ≥ 1)', a: ['0', '1', 'n', 'nelze'], e: 'Nula na kladný exponent je 0 (např. 0¹²¹² = 0).' },
        { t: 'mc', q: 'Záporný základ a sudý exponent dají výsledek:', a: ['Kladný', 'Záporný', 'Nulu', 'Podle velikosti základu'], e: 'Kladný základ → vždy kladné; záporný + sudý → kladné; záporný + lichý → záporné.' },
        { t: 'mc', q: 'Záporný základ a lichý exponent dají výsledek:', a: ['Záporný', 'Kladný', 'Nulu', 'Podle velikosti základu'], e: 'Záporný + lichý → záporné, např. (−2)⁵ = −32.' },
        { t: 'mc', q: '−2⁴ = ?', a: ['−16', '16', '−8', '8'], e: 'Mocnina patří jen ke 2, minus je před ní: −(2⁴) = −16. Ale (−2)⁴ = 16.' },
        { t: 'mc', q: '(−a)³ = ?', a: ['−a³', 'a³', '−3a', '3a'], e: 'Lichý exponent: minus zůstane.' },
        { t: 'mc', q: '(−b)⁶ = ?', a: ['b⁶', '−b⁶', '−6b', '6b'], e: 'Sudý exponent: minus zmizí.' },
        { t: 'mc', q: '(−d)²ⁿ = ?', a: ['d²ⁿ', '−d²ⁿ', '−2nd', 'dⁿ'], e: '2n je vždy sudé → minus zmizí.' },
        { t: 'num', gen: () => signQ() },
        { t: 'num', gen: () => signQ() },
        { t: 'num', gen: () => signQ() },
        /* ---------- Počítání s mocninami ---------- */
        { t: 'num', gen: () => expMulQ() },
        { t: 'num', gen: () => expDivQ() },
        { t: 'num', gen: () => expPowQ() },
        { t: 'num', gen: () => expMixQ() },
        { t: 'num', gen: () => expMixQ() },
        { t: 'num', gen: () => negQ() },
        { t: 'mc', gen: () => monoQ() },
        { t: 'mc', gen: () => monoQ() },
        { t: 'mc', q: '−99a⁵ / 11a² = ?', a: ['−9a³', '9a³', '−9a⁷', '−88a³'], e: '−99 : 11 = −9, a⁵⁻² = a³. Pozor na znaménko!' },
        { t: 'mc', q: '−16a²y / (−8ay) = ?', a: ['2a', '−2a', '2ay', '8a'], e: '−16 : (−8) = 2, a²⁻¹ = a, y se zkrátí.' },
        { t: 'mc', q: '125y³ : (−25y) = ?', a: ['−5y²', '5y²', '−5y³', '−100y²'], e: '125 : (−25) = −5, y³⁻¹ = y².' },
        { t: 'mc', q: '21h³ : 7s³ = ?', a: ['3h³ / s³', '3', '3(h/s)', '14h³ / s³'], e: 'Jiný základ (h a s) se nezkrátí: 3h³/s³ = 3·(h/s)³.' },
        { t: 'mc', q: '(3³)² = ?', a: ['3⁶', '3⁵', '6', '9⁶'], e: 'Exponenty se násobí: 3·2 = 6 → 3⁶ (= 729, ne 6).' },
        { t: 'mc', q: '[(−4)²]⁶ = ?', a: ['4¹²', '−4¹²', '4⁸', '(−4)⁸'], e: '(−4)¹², sudý exponent → 4¹².' },
        { t: 'mc', q: '[(−π)³]⁴ = ?', a: ['π¹²', '−π¹²', 'π⁷', '−π⁷'], e: '(−π)¹², sudý exponent → π¹².' },
        { t: 'txt', q: '(−3)¹⁰ : (−3)⁷ = ? (napiš číslo)', a: ['-27', '−27'], e: '(−3)³ = −27.' },
        { t: 'mc', q: '(3x / 4)² = ?', a: ['9x² / 16', '3x² / 4', '9x / 16', '6x² / 8'], e: 'Umocním všechno: 3² = 9, x², 4² = 16.' },
        { t: 'mc', q: '(−y / 0,5x)³ = ?', a: ['−8y³ / x³', '8y³ / x³', '−y³ / 0,5x³', '−0,125y³ / x³'], e: '(−y)³ = −y³, (0,5x)³ = 0,125x³; −y³ / 0,125x³ = −8y³/x³.' },
        { t: 'mc', q: '32x⁷ / (2x²)² = ?', a: ['8x³', '16x³', '8x⁵', '16x⁵'], e: '(2x²)² = 4x⁴; 32 : 4 = 8, x⁷⁻⁴ = x³.' },
        { t: 'mc', q: '(3p³ · 2p²) : p⁴ = ?', a: ['6p', '6p⁵', '5p', '6p⁹'], e: '3p³·2p² = 6p⁵; 6p⁵ : p⁴ = 6p.' },
        { t: 'mc', q: '(x / 2)² + x² / 2 = ?', a: ['3x² / 4', 'x² / 4', '2x² / 4', 'x⁴ / 4'], e: 'x²/4 + 2x²/4 = 3x²/4.' },
        { t: 'mc', q: '2a² · a³ − 3a³ · a² = ?', a: ['−a⁵', 'a⁵', '−a⁶', '−6a⁵'], e: '2a⁵ − 3a⁵ = −a⁵.' },
        { t: 'mc', q: '3 · (a² · b³)³ = ?', a: ['3a⁶b⁹', '27a⁶b⁹', '3a⁵b⁶', '9a⁶b⁹'], e: 'Trojka není v závorce, tak se neumocňuje.' },
        { t: 'mc', q: '(a² · b³)³ · a⁴ / (a³ · b²)³ = ?', a: ['a · b³', 'a² · b³', 'a · b⁶', 'a¹⁰ · b³'], e: 'a⁶b⁹·a⁴ / a⁹b⁶ = a⁶⁺⁴⁻⁹ · b⁹⁻⁶ = a·b³.' },
        { t: 'mc', q: '[(−a) · b]³ · (−a⁴ · b³)⁵ = ?', a: ['a²³ · b¹⁸', '−a²³ · b¹⁸', 'a²³ · b¹⁵', '−a¹² · b¹⁸'], e: '(−a³b³)·(−a²⁰b¹⁵) = a²³b¹⁸ (mínus krát mínus je plus).' },
        { t: 'mc', q: 'x⁴ · (−x)⁷ / [(−x)³ · x²] = ?', a: ['x⁶', '−x⁶', 'x⁸', '−x⁸'], e: 'x²·(−x)⁴ = x²·x⁴ = x⁶.' },
        { t: 'mc', q: '2(a²b)³ / b² · (b / a)² = ?', a: ['2a⁴b³', '2a⁸b', '2a⁴b⁵', '8a⁴b³'], e: '2a⁶b³/b² · b²/a² = 2a⁴b³.' },
        { t: 'mc', q: '[a²b⁷ / (b²(−a)⁴) · (−a)³ / b³]² = ?', a: ['a²b⁴', '−a²b⁴', 'a⁴b²', 'ab²'], e: 'Uvnitř: b⁵/a² · (−a³)/b³ = −ab²; na druhou → a²b⁴.' },
        { t: 'mc', q: '(−2 / 3²)³ = ?', a: ['−2³ / 3⁶', '2³ / 3⁶', '−2³ / 3⁵', '−6 / 3⁶'], e: 'Lichý exponent: minus zůstane. (3²)³ = 3⁶.' },
        { t: 'txt', q: '24 · 25 · 12 / (15 · 16) = ? (rozlož na prvočísla)', a: ['30'], e: '2⁵·3²·5² / (2⁴·3·5) = 2·3·5 = 30.' },
        { t: 'mc', q: '44h⁸ / [(−h)⁵ · 8h²] = ?', a: ['−11h / 2', '11h / 2', '−11h² / 2', '−5,5h⁸'], e: '(−h)⁵·8h² = −8h⁷; 44h⁸ / (−8h⁷) = −11h/2.' },
        /* ---------- Záporný exponent ---------- */
        { t: 'mc', q: '(2⁷)⁻³ = ?', a: ['1 / 2²¹', '2²¹', '1 / 2⁴', '−2²¹'], e: '2⁻²¹ = 1/2²¹.' },
        { t: 'mc', q: '4⁸ / 4⁻¹² = ?', a: ['4²⁰', '4⁻⁴', '4⁴', '1 / 4²⁰'], e: '8 − (−12) = 20.' },
        { t: 'mc', q: '(−2x)⁻⁴ = ?', a: ['1 / (16x⁴)', '−1 / (16x⁴)', '16x⁴', '−8x⁴'], e: '(−2x)⁴ = 16x⁴ (sudý exponent), záporný exponent → převrácená hodnota.' },
        { t: 'mc', q: '2⁻⁶ / 2⁵ = ?', a: ['1 / 2¹¹', '2⁻¹', '1 / 2', '2¹¹'], e: '−6 − 5 = −11.' },
        { t: 'mc', q: 'a⁻³ · a⁶ / (a⁻⁴ · a⁵) = ?', a: ['a²', 'a⁴', 'a', 'a¹⁸'], e: '(−3 + 6) − (−4 + 5) = 3 − 1 = 2.' },
        { t: 'mc', q: '5⁻¹ · 5⁻² / (5⁻³ · 5⁴) = ?', a: ['1 / 5⁴', '5⁴', '1 / 5²', '5⁻²'], e: '−3 − 1 = −4 → 1/5⁴.' },
        { t: 'txt', q: '3⁻³ · 9⁰ · (1/3)³ / [(1/3)² · 3⁻⁵] = ? (napiš číslo)', a: ['3'], e: '(1/3)ⁿ = 3⁻ⁿ: 3⁻⁶ / 3⁻⁷ = 3¹ = 3.' },
        { t: 'mc', q: '(7² · 2²)² · 2⁻² / [7³ · (−2²)²] = ?', a: ['7 / 4', '7 / 2', '4 / 7', '7 · 4'], e: '7⁴·2⁴·2⁻² / (7³·2⁴) = 7·2⁻² = 7/4.' },
        { t: 'mc', q: '(a² / b³)⁻² · (a⁻²b)³ / (ab)⁻² = ?', a: ['b¹¹ / a⁸', 'a⁸ / b¹¹', 'b¹¹ / a¹⁰', 'b⁶ / a⁴'], e: 'a⁻⁴b⁶ · a⁻⁶b³ · a²b² = a⁻⁸b¹¹.' },
        { t: 'mc', q: '(a²b)⁻² · (a⁻³)⁻² · b⁴ · b⁻³ = ?', a: ['a² / b', 'a²b', 'b / a²', 'a¹⁰ / b'], e: 'a⁻⁴b⁻² · a⁶ · b = a²b⁻¹ = a²/b.' },
        /* ---------- Odmocniny ---------- */
        { t: 'mc', q: 'Co je ⁿ√a?', a: ['Číslo, které umocněné na n dá a', 'a vydělené n', 'a umocněné na n', 'n umocněné na a'], e: '(ⁿ√a)ⁿ = a; √a je druhá odmocnina (²√a).' },
        { t: 'mc', q: 'ⁿ√(a · b) = ?', a: ['ⁿ√a · ⁿ√b', 'ⁿ√a + ⁿ√b', 'a · ⁿ√b', 'ⁿ√a · b'], e: 'Odmocnina součinu = součin odmocnin.' },
        { t: 'mc', q: 'ⁿ√(aⁿ · b) = ?', a: ['a · ⁿ√b', 'aⁿ · ⁿ√b', 'a · b', 'ⁿ√a · b'], e: 'ⁿ√aⁿ = a, ten vytknu před odmocninu (částečné odmocnění).' },
        { t: 'mc', q: 'ⁿ√(a / b) = ?', a: ['ⁿ√a / ⁿ√b', 'ⁿ√a / b', 'a / ⁿ√b', 'ⁿ√(a − b)'], e: 'Odmocnina podílu = podíl odmocnin: √(4/25) = 2/5.' },
        { t: 'txt', q: '√1024 = ?', a: ['32'], e: '1024 = 2¹⁰ = (2⁵)² → 2⁵ = 32.' },
        { t: 'mc', q: '√12 = ?', a: ['2√3', '3√2', '4√3', '6√2'], e: '12 = 2²·3 → 2√3.' },
        { t: 'mc', q: '√300 = ?', a: ['10√3', '3√10', '100√3', '30√10'], e: '300 = 10²·3 → 10√3.' },
        { t: 'mc', q: '∛432 = ?', a: ['6∛2', '2∛6', '12∛3', '6∛12'], e: '432 = 3³·2³·2 → 3·2·∛2 = 6∛2.' },
        { t: 'mc', q: '∜48 = ?', a: ['2∜3', '4∜3', '2∜12', '3∜2'], e: '48 = 2⁴·3 → 2∜3.' },
        { t: 'mc', q: '∜64 = ?', a: ['2√2', '4', '2∜2', '8'], e: '64 = 2⁶ = 2⁴·2² → 2·∜4 = 2√2.' },
        { t: 'mc', gen: () => sqrtPartQ() },
        { t: 'mc', gen: () => sqrtPartQ() },
        { t: 'mc', gen: () => cbrtPartQ() },
        { t: 'num', gen: () => rootProdQ() },
        { t: 'num', gen: () => rootProdQ() },
        { t: 'txt', q: '√15 · √25 · √135 = ?', a: ['225'], e: '√(15·25·135) = √50 625 = √225² = 225 (rozklad: 3⁴·5⁴ = (3·3·5·5)²).' },
        { t: 'mc', q: '2∛16 − ∛54 + 4∛4 · ∛4 = ?', a: ['9∛2', '4∛2', '7∛2', '5∛2'], e: '2∛16 = 4∛2, ∛54 = 3∛2, 4∛4·∛4 = 4∛16 = 8∛2 → 4 − 3 + 8 = 9.' },
        { t: 'mc', q: '√(14/9) · √(8/7) = ?', a: ['4 / 3', '2 / 3', '16 / 9', '4 / 9'], e: '√(14·8 / 9·7) = √(16/9) = 4/3.' },
        { t: 'mc', q: '∛4 / ∛32 = ?', a: ['1 / 2', '−1 / 2', '1 / 8', '2'], e: '∛(4/32) = ∛(1/8) = 1/2.' },
        /* ---------- Usměrňování zlomků ---------- */
        { t: 'mc', q: 'Co znamená usměrnit zlomek?', a: ['Odstranit odmocninu ze jmenovatele', 'Odstranit odmocninu z čitatele', 'Zkrátit zlomek', 'Převést zlomek na desetinné číslo'], e: 'Zlomek rozšířím tak, aby ve jmenovateli nezůstala odmocnina.' },
        { t: 'mc', q: '(a − b) · (a + b) = ?', a: ['a² − b²', 'a² + b²', '(a − b)²', 'a² − 2ab + b²'], e: 'Rozdíl čtverců; právě kvůli němu se rozšiřuje „opačným znaménkem“.' },
        { t: 'mc', q: 'Čím rozšíříš zlomek 1 / (√2 + 1), abys ho usměrnil?', a: ['(√2 − 1) / (√2 − 1)', '(√2 + 1) / (√2 + 1)', '√2 / √2', '2 / 2'], e: '(√2 + 1)(√2 − 1) = 2 − 1 = 1.' },
        { t: 'mc', gen: () => ratQ() },
        { t: 'mc', gen: () => ratQ() },
        { t: 'mc', q: '1 / ∛2 = ?', a: ['∛4 / 2', '∛2 / 2', '∛2 / 4', '√2 / 2'], e: 'Rozšířím ∛2²: ∛4 / ∛2³ = ∛4/2.' },
        { t: 'mc', q: '1 / ∛3 = ?', a: ['∛9 / 3', '∛3 / 3', '∛9 / 9', '√3 / 3'], e: 'Rozšířím ∛3²: ∛9/3.' },
        { t: 'mc', q: '1 / ∛16 = ?', a: ['∛4 / 4', '∛16 / 16', '∛4 / 16', '∛2 / 4'], e: '∛16 = 2∛2; 1/(2∛2) · ∛4/∛4 = ∛4 / (2·2) = ∛4/4.' },
        { t: 'mc', gen: () => conjQ() },
        { t: 'mc', gen: () => conjQ() },
        { t: 'mc', q: '√3 / (1 − √5) = ?', a: ['−(√3 + √15) / 4', '(√3 + √15) / 4', '(√3 − √15) / 4', '−(√3 + √15) / 6'], e: 'Rozšířím (1 + √5): jmenovatel 1 − 5 = −4, čitatel √3 + √15.' },
        { t: 'mc', q: '√2 / (√2 + √3) = ?', a: ['√6 − 2', '2 − √6', '√6 + 2', '(2 − √6) / 5'], e: 'Rozšířím (√2 − √3): (2 − √6) / (2 − 3) = √6 − 2.' },
        { t: 'mc', q: '(1 + √3) / (1 − √3) = ?', a: ['−2 − √3', '2 + √3', '−2 + √3', '(4 + 2√3) / 2'], e: 'Rozšířím (1 + √3): (4 + 2√3) / (1 − 3) = −2 − √3.' },
        { t: 'mc', q: '4√15 / (−√5 − √3) = ?', a: ['6√5 − 10√3', '10√3 − 6√5', '6√5 + 10√3', '−4'], e: '= −4√15(√5 − √3) / 2 = −2(5√3 − 3√5) = 6√5 − 10√3.' },
        { t: 'txt', q: '√2(√3 − √2) − √3(√2 − √3) = ? (napiš číslo)', a: ['1'], e: '√6 − 2 − √6 + 3 = 1.' },
        { t: 'mc', q: '(√2 − √3 + √6) · (√2 + √3 − √6) = ?', a: ['6√2 − 7', '2', '−7', '7 − 6√2'], e: 'Je to (√2 − X)(√2 + X) pro X = √3 − √6: 2 − (√3 − √6)² = 2 − (9 − 6√2) = 6√2 − 7.' },
        /* ---------- Racionální exponent ---------- */
        { t: 'mc', q: 'ⁿ√a = ?', a: ['a^(1/n)', 'aⁿ', 'a^(−n)', 'a / n'], e: 'Odmocnina = mocnina se zlomkem: √a = a^(1/2).' },
        { t: 'mc', q: 'ⁿ√(aᵐ) = ?', a: ['a^(m/n)', 'a^(n/m)', 'a^(m·n)', 'a^(m−n)'], e: 'Exponent pod odmocninou jde do čitatele, odmocnitel do jmenovatele.' },
        { t: 'mc', gen: () => ratExpQ() },
        { t: 'mc', gen: () => ratExpQ() },
        { t: 'mc', gen: () => ratSumQ() },
        { t: 'mc', q: 'a · √a · ∛a² : ⁶√a = ?', a: ['a²', 'a^(13/6)', 'a^(7/6)', 'a³'], e: 'a^(1 + 1/2 + 2/3 − 1/6) = a^(6/6 + 3/6 + 4/6 − 1/6) = a^(12/6) = a².' },
        { t: 'mc', q: '√(a · √(∛a² · √a)) = ?', a: ['a^(19/24)', 'a^(19/12)', 'a^(7/12)', 'a^(7/24)'], e: '∛a²·√a = a^(7/6); √ → a^(7/12); a·a^(7/12) = a^(19/12); √ → a^(19/24).' }
      ]
    },
    /* ===== Mocniny a odmocniny 2: prezentace 4–6 + sešit (Math note 1–2), 3 části po 25 ===== */
    {
      id: 'mat2-mocniny',
      subject: 'Matematika · 1. část',
      title: 'Mocniny – záporné exponenty a zlomky',
      note: 'Číselné exponenty jsou nahoře (a⁵, 2⁻³), zlomky v exponentu jako a^(1/2). Když se ptám na exponent nebo číslo, napiš jen číslo.',
      questions: [
        { t: 'mc', q: '(a/b)⁻ʳ = ? (a, b ≠ 0)', a: ['(b/a)ʳ', '−(a/b)ʳ', '(a/b)ʳ', '(−b/a)ʳ'], e: 'Záporný exponent u zlomku: zlomek převrátím a exponent je kladný.' },
        { t: 'mc', q: '1 : (a/b)ʳ = ?', a: ['(b/a)ʳ', '(a/b)ʳ', '1 − (a/b)ʳ', '(b/a)⁻ʳ'], e: '1 : (a/b)ʳ = 1 · (a/b)⁻ʳ = 1 · (b/a)ʳ.' },
        { t: 'mc', q: 'aʳ · aˢ = ?', a: ['a^(r+s)', 'a^(r·s)', 'a^(r−s)', '2a^(r+s)'], e: 'Stejný základ: exponenty sečtu.' },
        { t: 'mc', q: 'Zapiš bez zlomku jako mocninu čísla a: a²/a⁻² · (1/a²)⁻³ · a⁻² = ?', a: ['a⁸', 'a⁴', 'a⁻⁸', 'a²'], e: 'a²/a⁻² = a⁴; (1/a²)⁻³ = (a²)³ = a⁶; a⁴ · a⁶ · a⁻² = a⁸.' },
        { t: 'mc', q: 'Zapiš bez zlomku jako mocninu čísla a: 1/a⁻³ · 1/a³ · 1/a⁻¹ = ?', a: ['a¹ = a', 'a⁻¹', 'a⁷', '1'], e: 'a³ · a⁻³ · a¹ = a¹.' },
        { t: 'mc', q: 'Odstraň zápornou mocninu: (3/4)⁻⁴ = ?', a: ['(4/3)⁴', '(3/4)⁴', '−(3/4)⁴', '(−4/3)⁴'], e: 'Převrátím zlomek, exponent bude kladný.' },
        { t: 'txt', q: '(1/2)⁻² = ? (napiš číslo)', a: ['4', '2²', '2^2'], e: '(1/2)⁻² = 2² = 4.' },
        { t: 'mc', q: '(2/3)⁻² = ?', a: ['3²/2²', '2²/3²', '−2²/3²', '3/2'], e: '(2/3)⁻² = (3/2)² = 3²/2².' },
        { t: 'mc', q: '(3/2)⁻³ · (3/2)² = ?', a: ['2/3', '3/2', '(3/2)⁵', '(2/3)⁵'], e: 'Exponenty sečtu: −3 + 2 = −1 → (3/2)⁻¹ = 2/3.' },
        { t: 'mc', q: 'a²/b⁻³ : b²/a³ = ?', a: ['a⁵b', 'a⁻¹b⁵', 'a⁵b⁵', 'ab'], e: 'a²b³ · a³/b² = a⁵b.' },
        { t: 'mc', q: '(ab²)³ : (a²/b)² = ?', a: ['a⁻¹b⁸', 'ab⁸', 'a⁷b⁴', 'a⁻¹b⁴'], e: 'a³b⁶ : a⁴b⁻² = a⁻¹b⁸ = b⁸/a.' },
        { t: 'mc', q: '(a²b⁻²)⁻² : (a³/b⁻²)⁻³ = ?', a: ['a⁵b¹⁰', 'a⁵b⁻²', 'a⁻¹³b¹⁰', 'a⁵b²'], e: 'a⁻⁴b⁴ : (a³b²)⁻³ = a⁻⁴b⁴ : a⁻⁹b⁻⁶ = a⁵b¹⁰. (V prezentaci je výsledek a⁵b⁻², ten vyjde pro (a³/b²)⁻³.)' },
        { t: 'mc', q: 'Bez zlomků: a²b/c³ : ab²/c² = ?', a: ['ab⁻¹c⁻¹', 'ab⁻¹c', 'a³b³c⁻⁵', 'abc⁻¹'], e: 'a²b/c³ · c²/(ab²) = a¹b⁻¹c⁻¹.' },
        { t: 'mc', q: 'Bez zlomků: a²/c⁻³ : (a/c²)⁻² = ?', a: ['a⁴c⁻¹', 'a⁴c⁷', 'c⁻¹', 'a⁰c⁷'], e: 'a²c³ : (c²/a)² = a²c³ : c⁴a⁻² = a⁴c⁻¹.' },
        { t: 'mc', q: 'Bez zlomků: a⁻³b²/c⁻³ : (b³c/a²)² = ?', a: ['ab⁻⁴c', 'ab⁻⁴c⁻⁵', 'a⁻⁷b⁻⁴c', 'ab⁸c⁵'], e: 'a⁻³b²c³ : b⁶c²a⁻⁴ = a¹b⁻⁴c¹. (V prezentaci je c⁻⁵, to by vyšlo, kdyby c⁻³ bylo v čitateli.)' },
        { t: 'mc', q: '(c²d)³ : (−c/d⁴)⁻² = ?', a: ['c⁸/d⁵', '−c⁸/d⁵', 'c⁴/d⁵', 'c⁸d¹¹'], e: '(−c/d⁴)⁻² = (−d⁴/c)² = d⁸/c² (sudý exponent → minus zmizí); c⁶d³ : d⁸/c² = c⁶d³ · c²/d⁸ = c⁸d⁻⁵ = c⁸/d⁵.' },
        { t: 'mc', q: 'Zapiš bez zlomku: 2² / (3² · 5) = ?', a: ['2² · 3⁻² · 5⁻¹', '2² · 3² · 5', '2² · 3⁻² · 5', '2⁻² · 3² · 5⁻¹'], e: 'Co je ve jmenovateli, dostane záporný exponent.' },
        { t: 'mc', q: '5⁻² = ?', a: ['1/5²', '−5²', '−1/5²', '5²'], e: 'a⁻ⁿ = 1/aⁿ.' },
        { t: 'mc', q: '1 / 7⁻³ = ?', a: ['7³', '7⁻³', '−7³', '1/7³'], e: '1/a⁻ⁿ = aⁿ.' },
        { t: 'txt', q: '8² jako mocnina čísla 2: 2^? (napiš exponent)', a: ['6'], e: '8 = 2³ → (2³)² = 2⁶.' },
        { t: 'mc', q: 'Můžeš u b · (−b) rovnou sečíst exponenty jako u stejného základu?', a: ['Ne – b a −b nejsou stejný základ; b · (−b) = −b²', 'Ano, b · (−b) = b²', 'Ano, b · (−b) = (−b)²', 'Ne, výsledek je 0'], e: 'V sešitě: b · (−b) NELZE brát jako stejný základ. Nejdřív vytkni minus.' },
        { t: 'mc', q: 'b⁻³ · (−b)⁵ / (−b)⁴ = ?', a: ['−1/b²', '1/b²', '−b²', 'b⁻⁶'], e: '(−b)⁵ = −b⁵ (lichý), (−b)⁴ = b⁴ (sudý): −b⁻³⁺⁵⁻⁴ = −b⁻² = −1/b².' },
        { t: 'num', gen: () => negQ() },
        { t: 'num', gen: () => expMixQ() },
        { t: 'num', gen: () => signQ() }
      ]
    },
    {
      id: 'mat2-odmocniny',
      subject: 'Matematika · 2. část',
      title: 'Odmocniny a usměrňování',
      note: 'ⁿ√ je n-tá odmocnina, ∛ třetí, ∜ čtvrtá. Když se ptám na číslo, napiš jen číslo.',
      questions: [
        { t: 'mc', q: 'Co je odmocnina?', a: ['Opačná operace k mocnině: hledáme číslo, které umocněné na n dá původní číslo', 'Opačná operace k násobení', 'Číslo vydělené n', 'Mocnina se záporným exponentem'], e: '(ⁿ√a)ⁿ = a a ⁿ√(aⁿ) = a.' },
        { t: 'txt', q: 'ⁿ√0 = ?', a: ['0'], e: 'Základní vztahy: ⁿ√0 = 0, ⁿ√1 = 1, ¹√a = a.' },
        { t: 'mc', q: '¹√a = ?', a: ['a', '1', '√a', 'a^(1/2)'], e: 'První odmocnina čísla je to samé číslo.' },
        { t: 'txt', q: '√1024 = ?', a: ['32'], e: '1024 = 2¹⁰ → 2⁵ = 32.' },
        { t: 'mc', q: '√18 = ?', a: ['3√2', '2√3', '9√2', '6√3'], e: '18 = 3² · 2.' },
        { t: 'mc', q: '∛16 = ?', a: ['2∛2', '4∛2', '2∛4', '8∛2'], e: '16 = 2³ · 2.' },
        { t: 'mc', q: '∜64 = ?', a: ['2∜2² = 2√2', '4', '2∜2', '8'], e: '64 = 2⁴ · 2² → 2∜2².' },
        { t: 'txt', q: '√30 · √420 · √14 = ?', a: ['420'], e: '30 · 420 · 14 = 176 400 = 420².' },
        { t: 'txt', q: '∛9 · ∛24 = ?', a: ['6'], e: '∛(9 · 24) = ∛216 = 6.' },
        { t: 'mc', q: '√162 = ?', a: ['9√2', '2√9', '3√18', '81√2'], e: '162 = 3·3·3·3·2 = 9² · 2 → 9√2.' },
        { t: 'mc', q: 'Usměrni: 1 / ∛12 = ?', a: ['∛18 / 6', '∛12 / 12', '∛144 / 6', '∛18 / 12'], e: 'Rozšířím ∛12²: ∛144 / 12; ∛144 = ∛(2³ · 18) = 2∛18 → 2∛18 / 12 = ∛18 / 6.' },
        { t: 'mc', q: 'Usměrni: 3 / (√7 + 1) = ?', a: ['(√7 − 1) / 2', '(√7 + 1) / 2', '3(√7 − 1) / 8', '√7 − 1'], e: 'Rozšířím (√7 − 1): 3(√7 − 1) / (7 − 1) = 3(√7 − 1) / 6 = (√7 − 1) / 2.' },
        { t: 'mc', q: 'Usměrni: (3√5 − √3) / √15 = ?', a: ['(5√3 − √5) / 5', '(3√5 − √3) / 15', '5√3 − √5', '(15√3 − √5) / 5'], e: '(3√5 − √3)√15 / 15 = (3·5·√3 − 3√5) / 15 = 3(5√3 − √5) / 15 = (5√3 − √5) / 5.' },
        { t: 'mc', q: 'A² − B² = ?', a: ['(A − B) · (A + B)', '(A − B)²', 'A² − 2AB + B²', '(A + B)²'], e: 'Rozdíl čtverců.' },
        { t: 'mc', q: '(A − B)² = ?', a: ['A² − 2AB + B²', 'A² − B²', 'A² + B²', 'A² − AB + B²'], e: 'Pozor: A² − B² ≠ (A − B)²!' },
        { t: 'mc', q: 'Lze zkrátit (6 − √7) / 2 na 3 − √7?', a: ['Ne – jsou to 2 členy; krátit lze jen v násobku', 'Ano, 6 : 2 = 3', 'Ano, vždy', 'Ne, protože 7 je prvočíslo'], e: 'Musel bys vydělit oba členy: (6 − √7)/2 = 3 − √7/2.' },
        { t: 'mc', q: 'Co je usměrnění zlomku?', a: ['Odstranění odmocniny ze jmenovatele vynásobením zlomku jedničkou (podílem dvou stejných hodnot)', 'Odstranění odmocniny z čitatele', 'Zkrácení zlomku', 'Převrácení zlomku'], e: 'Jedničku napíšu jako podíl dvou stejných hodnot, aby po roznásobení zmizela odmocnina ze jmenovatele.' },
        { t: 'mc', q: 'Usměrni: 9 / √18 = ?', a: ['3√2 / 2', '√18 / 18', '9√2 / 2', '√2 / 2'], e: '9√18 / 18 = √18 / 2 = 3√2 / 2.' },
        { t: 'mc', q: 'Usměrni: 1 / ∛16 = ?', a: ['∛2² / 4', '∛16 / 16', '∛4 / 16', '∛2 / 4'], e: '∛16 = 2∛2 → 1/(2∛2) · ∛2²/∛2² = ∛2² / 4.' },
        { t: 'mc', q: 'Usměrni: 1 / (√3 − 1) = ?', a: ['(√3 + 1) / 2', '(√3 − 1) / 2', '√3 + 1', '(√3 + 1) / 4'], e: 'Rozšířím (√3 + 1): jmenovatel 3 − 1 = 2.' },
        { t: 'mc', q: 'Usměrni: √3 / (1 − √5) = ?', a: ['−(√3 + √15) / 4', '(√3 + √15) / 4', '(√3 − √15) / 4', '−(√3 + √15) / 6'], e: 'Rozšířím (1 + √5): jmenovatel 1 − 5 = −4.' },
        { t: 'mc', q: '(√2 − √3 + √6) · (√2 + √3 − √6) = ?', a: ['6√2 − 7', '2', '−7', '7 − 6√2'], e: '(√2 − X)(√2 + X) pro X = √3 − √6: 2 − (9 − 6√2) = 6√2 − 7.' },
        { t: 'mc', gen: () => sqrtPartQ() },
        { t: 'mc', gen: () => ratQ() },
        { t: 'mc', gen: () => conjQ() }
      ]
    },
    {
      id: 'mat2-racionalni',
      subject: 'Matematika · 3. část',
      title: 'Mocniny s racionálním exponentem',
      note: 'Zlomek v exponentu je zapsaný a^(m/n). ⁵√ = pátá odmocnina, ¹²√ = dvanáctá.',
      questions: [
        { t: 'mc', q: 'ⁿ√a = ?', a: ['a^(1/n)', 'aⁿ', 'a^(−n)', 'n · a'], e: 'Odmocnina = mocnina se zlomkem.' },
        { t: 'mc', q: 'ⁿ√(aᵐ) = ?', a: ['a^(m/n)', 'a^(n/m)', 'a^(m·n)', 'a^(m−n)'], e: 'Exponent pod odmocninou do čitatele, odmocnitel do jmenovatele.' },
        { t: 'mc', q: 'Platí pro racionální exponent stejná pravidla jako pro celočíselný?', a: ['Ano, budou platit', 'Ne, žádná', 'Jen pro násobení', 'Jen pro záporné exponenty'], e: 'Pro a, b > 0 platí všechna pravidla.' },
        { t: 'mc', q: '⁷√3 = ?', a: ['3^(1/7)', '3⁷', '7^(1/3)', '3⁻⁷'], e: 'ⁿ√a = a^(1/n).' },
        { t: 'mc', q: '⁶√(a³) = ?', a: ['a^(1/2)', 'a²', 'a¹⁸', 'a⁻³'], e: 'a^(3/6) = a^(1/2).' },
        { t: 'mc', q: '⁵√(a⁻⁶) = ?', a: ['a^(−6/5)', 'a^(−5/6)', 'a^(6/5)', 'a⁻³⁰'], e: 'Exponent −6 do čitatele.' },
        { t: 'mc', q: '(1 / ∜a)⁶ = ?', a: ['a^(−3/2)', 'a^(3/2)', 'a^(−2/3)', 'a⁻²⁴'], e: '1/∜a = a^(−1/4); (−1/4) · 6 = −6/4 = −3/2.' },
        { t: 'mc', q: '⁶√(a¹⁵) = ?', a: ['a^(5/2)', 'a^(2/5)', 'a⁹', 'a^(15/2)'], e: '15/6 = 5/2.' },
        { t: 'mc', q: '¹²√(a¹⁸) = ?', a: ['a^(3/2)', 'a^(2/3)', 'a⁶', 'a³'], e: '18/12 = 3/2.' },
        { t: 'mc', q: '∜4 = ?', a: ['2^(1/2) = √2', '2', '2^(1/4)', '2²'], e: '∜4 = ∜2² = 2^(2/4) = 2^(1/2).' },
        { t: 'mc', q: '∛(a · √(a¹⁰)) = ?', a: ['a²', 'a^(11/3)', 'a^(11/6)', 'a⁵'], e: '√a¹⁰ = a⁵; a · a⁵ = a⁶; ∛a⁶ = a².' },
        { t: 'mc', q: '√3 · ∛9 = ?', a: ['3^(7/6)', '3^(5/6)', '3^(1/3)', '3^(3/2)'], e: '3^(1/2) · 3^(2/3) = 3^(3/6 + 4/6) = 3^(7/6).' },
        { t: 'mc', q: '√3 · ∜3 · ⁵√9 = ?', a: ['3^(23/20)', '3^(4/11)', '3^(19/20)', '3^(3/20)'], e: '1/2 + 1/4 + 2/5 = 10/20 + 5/20 + 8/20 = 23/20.' },
        { t: 'mc', q: '√a · ∛(a²) · ⁶√(a⁵) = ?', a: ['a²', 'a^(8/11)', 'a^(13/6)', 'a^(5/3)'], e: 'a^(1/2 + 2/3 + 5/6) = a^(3/6 + 4/6 + 5/6) = a^(12/6) = a².' },
        { t: 'mc', q: '²√(a¹) = ?', a: ['√a', 'a²', '2a', 'a/2'], e: 'Druhá odmocnina se dvojka nepíše: ²√a = √a.' },
        { t: 'mc', q: 'x · √(x³) · ∛(x²) : ⁶√(x⁷) = ?', a: ['x²', 'x^(19/6)', 'x^(13/3)', 'x³'], e: 'x^(1 + 3/2 + 2/3) = x^(19/6); x^(19/6 − 7/6) = x^(12/6) = x².' },
        { t: 'mc', q: '1 / √5 jako mocnina čísla 5 = ?', a: ['5^(−1/2)', '5^(1/2)', '5⁻²', '−5^(1/2)'], e: 'V sešitě je přeškrtnuto: 1/√5 ≠ 5^(1/2). Převrácená hodnota → záporný exponent: 5^(−1/2).' },
        { t: 'mc', q: 'a · √a · ∛a² : ⁶√a = ?', a: ['a²', 'a^(13/6)', 'a^(7/6)', 'a³'], e: 'a^(1 + 1/2 + 2/3 − 1/6) = a^(12/6) = a².' },
        { t: 'mc', q: '√(a · √(∛a² · √a)) = ?', a: ['a^(19/24)', 'a^(19/12)', 'a^(7/12)', 'a^(7/24)'], e: '∛a²·√a = a^(7/6); √ → a^(7/12); a·a^(7/12) = a^(19/12); √ → a^(19/24).' },
        { t: 'txt', q: '8^(2/3) = ? (napiš číslo)', a: ['4'], e: '∛8 = 2, pak 2² = 4.' },
        { t: 'mc', q: 'a^(−1/2) = ?', a: ['1 / √a', '−√a', '√a / 2', '−1 / a²'], e: 'Záporný exponent → převrácená hodnota, 1/2 → druhá odmocnina.' },
        { t: 'mc', gen: () => ratExpQ() },
        { t: 'mc', gen: () => ratExpQ() },
        { t: 'mc', gen: () => ratSumQ() },
        { t: 'mc', gen: () => ratSumQ() }
      ]
    }
  ];

  /* ---------- Dějepis ---------- */
  const shuf = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const EVENTS = [['nástup Jana Lucemburského na trůn', 1310], ['bitva u Kresčaku', 1346], ['založení univerzity v Praze', 1348], ['Dekret kutnohorský', 1409], ['upálení Jana Husa', 1415], ['první pražská defenestrace', 1419], ['bitva na Vítkově', 1420], ['sněm v Čáslavi', 1421], ['smrt Jana Žižky', 1424], ['bitva u Lipan', 1434], ['Basilejská kompaktáta', 1436], ['zvolení Jiřího z Poděbrad králem', 1458], ['smrt Jiřího z Poděbrad', 1471]];
  function earlierQ() {
    const [A, B] = shuf(EVENTS).slice(0, 2), first = A[1] < B[1] ? A : B, other = first === A ? B : A;
    return { q: `Co bylo dřív: ${A[0]}, nebo ${B[0]}?`, a: [first[0], other[0]], e: `${first[0]}: ${first[1]}, ${other[0]}: ${other[1]}.` };
  }

  /* ---------- Číslicová technika: funkce tří proměnných C, B, A ---------- */
  const POS = ['C', 'B', 'A'], NEG = ['C̄', 'B̄', 'Ā'];
  const bits = m => [m >> 2 & 1, m >> 1 & 1, m & 1];
  const bin = m => bits(m).join('');
  const pop = m => bits(m).reduce((s, x) => s + x, 0);
  const minterm = m => bits(m).map((b, i) => b ? POS[i] : NEG[i]).join('·');
  const maxterm = m => bits(m).map((b, i) => b ? NEG[i] : POS[i]).join(' + ');
  const comp = S => [0, 1, 2, 3, 4, 5, 6, 7].filter(m => !S.includes(m));
  const randSet = (lo, hi) => shuf([0, 1, 2, 3, 4, 5, 6, 7]).slice(0, r(lo, hi)).sort((a, b) => a - b);
  // S with one row added or removed (a near miss for wrong answers); never empty or all 8
  function flip(S) {
    for (;;) { const m = r(0, 7), T = S.includes(m) ? S.filter(x => x !== m) : [...S, m].sort((a, b) => a - b); if (T.length > 0 && T.length < 8) return T; }
  }
  // the right answer first, then up to 3 different wrong ones
  function uniq(right, cands) {
    const out = [right];
    for (const c of cands) if (!out.includes(c) && out.length < 4) out.push(c);
    return out;
  }
  // a term = [C, B, A], each 0, 1 or 2 (2 = the variable drops out)
  const covers = (t, m) => bits(m).every((b, i) => t[i] === 2 || t[i] === b);
  const termStr = t => t.map((v, i) => v === 2 ? '' : v ? POS[i] : NEG[i]).filter(Boolean).join('·') || '1';
  const exprStr = T => T.length ? T.map(termStr).join(' + ') : '0';
  const lits = t => t.filter(v => v !== 2).length;
  const ALLTERMS = [];
  for (let x = 0; x < 27; x++) { const t = [x / 9 | 0, (x / 3 | 0) % 3, x % 3]; ALLTERMS.push({ t, cov: [0, 1, 2, 3, 4, 5, 6, 7].filter(m => covers(t, m)) }); }
  // the smallest sum of products (what you get from the map): fewest loops, then fewest letters
  function simplify(S) {
    const imp = ALLTERMS.filter(p => p.cov.every(m => S.includes(m)));
    const primes = imp.filter(p => !imp.some(q => q.cov.length > p.cov.length && p.cov.every(m => q.cov.includes(m))));
    let best = null, bestCost = Infinity;
    for (let mask = 1; mask < 1 << primes.length; mask++) {
      const ch = primes.filter((p, i) => mask >> i & 1);
      if (!S.every(m => ch.some(p => p.cov.includes(m)))) continue;
      const cost = ch.length * 100 + ch.reduce((s, p) => s + lits(p.t), 0);
      if (cost < bestCost) { bestCost = cost; best = ch; }
    }
    return (best || []).map(p => p.t).sort((a, b) => lits(a) - lits(b));
  }
  const cells = t => ALLTERMS.find(p => p.t.join() === t.join()).cov;
  function truthTab(S) {
    return { head: ['n', 'C', 'B', 'A', 'f'], rows: [0, 1, 2, 3, 4, 5, 6, 7].map(m => [m, ...bits(m), { a: S.includes(m) ? '1' : '0' }]) };
  }
  const KMAP = [[0, 2, 3, 1], [4, 6, 7, 5]];
  function kmapTab(S) {
    return { head: ['C \\ BA', '00', '10', '11', '01'], side: true, rows: KMAP.map((row, c) => [String(c), ...row.map(m => ({ a: S.includes(m) ? '1' : '0' }))]) };
  }
  // fill a table from a simplified expression
  function exprTabQ(tab, text) {
    const S = randSet(2, 5), T = simplify(S);
    return { q: `${text} f = ${exprStr(T)}.`, ...tab(S), e: `${T.map(t => termStr(t) + ' → buňky ' + cells(t).join(', ')).join('; ')}. Celkem f = Σ(${S.join(', ')}).` };
  }
  // which term a loop of 2 or 4 cells gives
  function loopQ() {
    const pool = ALLTERMS.filter(p => p.cov.length === 2 || p.cov.length === 4);
    const P = pool[r(0, pool.length - 1)];
    const same = pool.filter(p => p.cov.length === P.cov.length && p !== P);
    const kept = P.t.map((v, i) => v === 2 ? null : `${POS[i]} = ${v}`).filter(Boolean);
    const gone = P.t.map((v, i) => v === 2 ? POS[i] : null).filter(Boolean);
    return { q: `Smyčka v mapě obsahuje buňky ${P.cov.join(', ')}. Jaký člen z ní vznikne?`, a: uniq(termStr(P.t), shuf(same).map(p => termStr(p.t))), e: `Nemění se ${kept.join(', ')} → zůstanou (0 s pruhem). Mění se ${gone.join(' a ')} → vypadne. Člen: ${termStr(P.t)}.` };
  }
  function simpQ() {
    for (;;) {
      const S = randSet(2, 6), T = simplify(S);
      if (T.length === 1 && lits(T[0]) === 3) continue; // a single row: nothing to simplify
      const right = exprStr(T), wrong = [];
      for (let k = 0; k < 20; k++) wrong.push(exprStr(simplify(flip(S))));
      const a = uniq(right, wrong);
      if (a.length < 4) continue;
      return { q: `Zjednoduš mapou: f = Σ(${S.join(', ')}).`, a, e: `Smyčky: ${T.map(t => termStr(t) + ' = buňky ' + cells(t).join(', ')).join('; ')}. f = ${right}.` };
    }
  }
  // gates after simplification: NOT for each variable with a bar, AND for each term with 2+ letters, one OR
  function gatesQ() {
    for (;;) {
      const S = randSet(3, 6), T = simplify(S);
      if (T.length < 2) continue;
      const neg = [0, 1, 2].filter(i => T.some(t => t[i] === 0)).length, and = T.filter(t => lits(t) >= 2).length;
      const Q = [['Kolik invertorů (NOT)', neg], ['Kolik hradel AND', and], ['Kolik vstupů má hradlo OR', T.length]][r(0, 2)];
      return { q: `${Q[0]} potřebuješ pro zjednodušenou funkci f = ${exprStr(T)}?`, a: Q[1], unit: '', e: `NOT: ${neg} (proměnné s pruhem), AND: ${and} (členy se 2 a více písmeny; samotné písmeno AND nepotřebuje), OR: 1 s ${T.length} vstupy.` };
    }
  }
  const WORDS = [['aspoň 2 ze 3 vypínačů', n => n >= 2], ['právě 2 ze 3 vypínačů', n => n === 2], ['právě 1 vypínač', n => n === 1], ['aspoň 1 vypínač', n => n >= 1], ['lichý počet vypínačů', n => n % 2 === 1], ['nejvýš 1 vypínač', n => n <= 1]];
  const wordSet = fn => [0, 1, 2, 3, 4, 5, 6, 7].filter(m => fn(pop(m)));
  function wordQ() {
    const [txt, fn] = WORDS[r(0, WORDS.length - 1)], S = wordSet(fn);
    return { q: `Tři vypínače C, B, A. Lampa svítí, když je zapnutý ${txt}. Jaká je funkce?`, a: uniq(`Σ(${S.join(', ')})`, shuf(WORDS).map(([, g]) => `Σ(${wordSet(g).join(', ')})`)), e: `Vypiš řádky s daným počtem jedniček: Σ(${S.join(', ')}).` };
  }

  /* ---------- Matematika: mocniny a odmocniny ---------- */
  const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  const sup = n => String(n).replace(/-/g, '⁻').replace(/\d/g, d => SUP[d]);
  const mn = n => String(n).replace('-', '−'); // a real minus sign in text
  const pm = n => n < 0 ? `(${mn(n)})` : String(n); // negative numbers in brackets inside a calculation
  const big = (lo, hi) => { for (;;) { const v = r(lo, hi); if (Math.abs(v) > 1) return v; } };
  const gcd = (a, b) => b ? gcd(b, a % b) : Math.abs(a);
  const frac = (p, q) => { if (q < 0) { p = -p; q = -q; } const d = gcd(p, q) || 1; p /= d; q /= d; return q === 1 ? mn(p) : `${mn(p)}/${q}`; };
  const ROOT = n => n === 2 ? '√' : n === 3 ? '∛' : n === 4 ? '∜' : sup(n) + '√';
  const mvar = () => ['a', 'b', 'x', 'y', 'm', 'p'][r(0, 5)];
  const nz = (lo, hi) => { for (;;) { const v = r(lo, hi); if (v) return v; } };
  const vpow = (v, e) => e === 0 ? '1' : e === 1 ? v : v + sup(e);
  // a^(p/q) written out: whole exponents go up top, fractions as a^(p/q)
  const fexp = (v, p, q) => { const d = gcd(p, q) || 1; return q / d === 1 ? vpow(v, p / d) : `${v}^(${frac(p, q)})`; };
  // a monomial like −3m⁴ (coefficient 1 and −1 are not written)
  const mono = (c, v, e) => e === 0 ? mn(c) : (c === 1 ? '' : c === -1 ? '−' : mn(c)) + vpow(v, e);

  function expMulQ() {
    const v = mvar(), m = r(2, 12), n = r(2, 12);
    return { q: `${v}${sup(m)} · ${v}${sup(n)} = ${v}^? Napiš exponent.`, a: m + n, unit: '', e: `Exponenty sečtu: ${m} + ${n} = ${m + n}.` };
  }
  function expDivQ() {
    const v = mvar(), m = r(2, 14), n = r(1, 12);
    return { q: `${v}${sup(m)} : ${v}${sup(n)} = ${v}^? Napiš exponent.`, a: m - n, unit: '', e: `Základ opíšu, exponenty odečtu: ${m} − ${n} = ${mn(m - n)}.` };
  }
  function expPowQ() {
    const v = mvar(), m = big(-5, 7), n = big(-4, 5);
    return { q: `(${v}${sup(m)})${sup(n)} = ${v}^? Napiš exponent.`, a: m * n, unit: '', e: `Exponenty vynásobím: ${mn(m)} · ${pm(n)} = ${mn(m * n)}.` };
  }
  function expMixQ() {
    const v = mvar(), [p, q, s, t] = [nz(-6, 9), nz(-6, 9), nz(-6, 9), nz(-6, 9)], e = p + q - s - t;
    return { q: `(${v}${sup(p)} · ${v}${sup(q)}) / (${v}${sup(s)} · ${v}${sup(t)}) = ${v}^? Napiš exponent.`, a: e, unit: '', e: `Nahoře ${mn(p)} + ${pm(q)} = ${mn(p + q)}, dole ${mn(s)} + ${pm(t)} = ${mn(s + t)}; ${mn(p + q)} − ${pm(s + t)} = ${mn(e)}.` };
  }
  function negQ() {
    for (;;) {
      const b = [2, 3, 4, 5, 10][r(0, 4)], n = r(1, 4), v = Math.pow(b, n);
      if (v > 1000) continue;
      return { q: `${b}${sup(-n)} = 1 / ?`, a: v, unit: '', e: `${b}${sup(-n)} = 1 / ${b}${sup(n)} = 1 / ${v}.` };
    }
  }
  function signQ() {
    const k = r(2, 3), n = r(2, 5), f = r(0, 4);
    if (f === 3) { const big = r(1000, 2100); return { q: `(−1)${sup(big)} = ?`, a: big % 2 ? -1 : 1, unit: '', e: big % 2 ? 'Lichý exponent → −1.' : 'Sudý exponent → 1.' }; }
    if (f === 4) { const big = r(1000, 2100); return { q: `−1${sup(big)} = ?`, a: -1, unit: '', e: 'Mocnina patří jen k jedničce: −(1ⁿ) = −1.' }; }
    const pw = Math.pow(-k, n), plain = Math.pow(k, n);
    if (f === 0) return { q: `(−${k})${sup(n)} = ?`, a: pw, unit: '', e: `${n % 2 ? 'Lichý' : 'Sudý'} exponent → ${mn(pw)}.` };
    if (f === 1) return { q: `−${k}${sup(n)} = ?`, a: -plain, unit: '', e: `Mocnina patří jen k ${k}: −(${k}${sup(n)}) = ${mn(-plain)}.` };
    return { q: `−(−${k})${sup(n)} = ?`, a: -pw, unit: '', e: `(−${k})${sup(n)} = ${mn(pw)}, a minus před závorkou → ${mn(-pw)}.` };
  }
  // (12m⁷) : (4m⁴) = 3m³
  function monoQ() {
    const v = mvar(), c2 = nz(-9, 9), q0 = nz(-6, 6), c1 = c2 * q0, m = r(3, 9), n = r(1, m - 1), d = m - n;
    if (Math.abs(c2) === 1) return monoQ();
    const right = mono(q0, v, d);
    return { q: `(${mono(c1, v, m)}) : (${mono(c2, v, n)}) = ?`, a: uniq(right, [mono(-q0, v, d), mono(q0, v, m + n), mono(q0, v, d + 1), mono(c1 - c2, v, d), mono(-q0, v, m + n)]), e: `Čísla vydělím: ${mn(c1)} : ${pm(c2)} = ${mn(q0)}; exponenty odečtu: ${m} − ${n} = ${d}.` };
  }
  // √50 = 5√2
  function sqrtPartQ() {
    const s = [2, 3, 5, 6, 7][r(0, 4)], k = r(2, 9), N = k * k * s;
    return { q: `Částečně odmocni: √${N} = ?`, a: uniq(`${k}√${s}`, [`${s}√${k}`, `${k + 1}√${s}`, `${k}√${k * s}`, `${k - 1}√${s}`, `${k * s}√${k}`]), e: `${N} = ${k}² · ${s} → √${k}² · √${s} = ${k}√${s}.` };
  }
  function cbrtPartQ() {
    const s = [2, 3, 4, 5][r(0, 3)], k = r(2, 5), N = k * k * k * s;
    return { q: `Částečně odmocni: ∛${N} = ?`, a: uniq(`${k}∛${s}`, [`${s}∛${k}`, `${k + 1}∛${s}`, `${k * k}∛${s}`, `${k}∛${k * s}`]), e: `${N} = ${k}³ · ${s} → ${k}∛${s}.` };
  }
  function rootProdQ() {
    for (;;) {
      const s = [2, 3, 5, 6, 7][r(0, 4)], u = r(1, 4), w = r(1, 4), a = s * u * u, b = s * w * w;
      if (a === b) continue;
      return { q: `√${a} · √${b} = ?`, a: s * u * w, unit: '', e: `√(${a} · ${b}) = √${a * b} = ${s * u * w}.` };
    }
  }
  // k / √n, usměrnění
  function ratQ() {
    const n = [2, 3, 5, 6, 7, 10][r(0, 5)], k = r(1, 12), d = gcd(k, n), num = k / d, den = n / d;
    const root = c => (c === 1 ? '' : c) + `√${n}`;
    const right = den === 1 ? root(num) : `${root(num)} / ${den}`;
    return { q: `Usměrni: ${k} / √${n} = ?`, a: uniq(right, [root(k), `${k} / ${n}`, `${root(1)} / ${k * n}`, `${root(k)} / ${n + 1}`, `${k} / ${n + 1}`]), e: `Rozšířím √${n}: ${root(k)} / ${n}${d > 1 ? ` a zkrátím ${d}` : ''} → ${right}.` };
  }
  // 1 / (√n ± 1)
  function conjQ() {
    const n = [2, 3, 5, 6, 7, 10, 11][r(0, 6)], plus = Math.random() < 0.5, s = plus ? '+' : '−', o = plus ? '−' : '+', d = n - 1;
    const right = d === 1 ? `√${n} ${o} 1` : `(√${n} ${o} 1) / ${d}`;
    return { q: `Usměrni: 1 / (√${n} ${s} 1) = ?`, a: uniq(right, [`(√${n} ${s} 1) / ${d}`, `(√${n} ${o} 1) / ${n + 1}`, `√${n} ${s} 1`, `(√${n} ${o} 1) / ${n}`, `√${n} ${o} 1`]), e: `Rozšířím (√${n} ${o} 1): jmenovatel ${n} − 1 = ${d} (rozdíl čtverců).` };
  }
  // ⁿ√(aᵐ) = a^(m/n)
  function ratExpQ() {
    const v = mvar();
    for (;;) {
      const n = r(2, 6), m = r(1, 7);
      if (m % n === 0) continue;
      const right = fexp(v, m, n);
      return { q: `${ROOT(n)}(${vpow(v, m)}) = ?`, a: uniq(right, [fexp(v, n, m), vpow(v, m * n), fexp(v, m, n + 1), fexp(v, m - n, n), fexp(v, 1, m * n)]), e: `Exponent ${m} do čitatele, odmocnitel ${n} do jmenovatele → ${right}.` };
    }
  }
  // a^(p/q) · a^(s/t)
  function ratSumQ() {
    const v = mvar(), Q = [2, 3, 4, 6];
    const q1 = Q[r(0, 3)], q2 = Q[r(0, 3)], p1 = r(1, q1 - 1), p2 = r(1, q2 - 1);
    const right = fexp(v, p1 * q2 + p2 * q1, q1 * q2);
    return { q: `${fexp(v, p1, q1)} · ${fexp(v, p2, q2)} = ?`, a: uniq(right, [fexp(v, p1 * p2, q1 * q2), fexp(v, p1 + p2, q1 + q2), fexp(v, p1 * q2 - p2 * q1, q1 * q2), fexp(v, p1 + p2, q1 * q2), fexp(v, p1 * q2 + p2 * q1, q1 + q2)]), e: `Exponenty sečtu: ${frac(p1, q1)} + ${frac(p2, q2)} = ${frac(p1 * q2 + p2 * q1, q1 * q2)}.` };
  }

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
