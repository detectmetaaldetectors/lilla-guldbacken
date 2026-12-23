// Helpsectie: alle uitleg over het spel staat hier, niet meer verspreid door het spel.
// Per taal een lijst hoofdstukken: [icoon, titel, html].

const NL = {
  title: 'Help',
  intro: 'Alles over het spel, het goudwassen en de knoppen. Tik op een onderwerp om het open te klappen.',
  close: 'Sluiten',
  sections: [
    ['🌲', 'Het spel', `
      <p><b>Lilla Guldbäcken</b> is een rustig spel. Er is geen haast en geen tijdslimiet, en je kunt niets kwijtraken.</p>
      <ul>
        <li>Je hebt een leeg rood huisje (een <i>stuga</i>) geërfd, vlak bij een beek in Zweden.</li>
        <li>In de beek <b>was je grind</b>. Daarin vind je goud, edelstenen, erts en soms een oude schat.</li>
        <li>Je vondsten <b>verkoop</b> je bij de goudsmid in het dorp.</li>
        <li>Met dat geld koop je <b>betere pannen</b>, <b>gereedschap</b> en <b>meubels</b> voor je stuga.</li>
        <li>Met de trein <b>reis</b> je naar nieuwe beken, steeds verder naar het noorden. Daar is meer en mooier goud te vinden.</li>
      </ul>
      <h4>Dag en nacht</h4>
      <p>Elke pan kost wat tijd, en na een pan of vijftien wordt het avond. 's Avonds en 's nachts kun je gewoon doorgaan. Slaap je in je stuga, dan begint er een nieuwe dag met een nieuwe goudprijs.</p>
      <h4>Opslaan</h4>
      <p>Je voortgang wordt vanzelf bewaard op dit apparaat, in deze browser. Een ander apparaat of webadres begint met een lege rugzak.</p>`],
    ['🥇', 'Goudwassen: hoe het werkt', `
      <p>Goud is ongeveer <b>19 keer zo zwaar als water</b> en 7 keer zo zwaar als gewoon zand. Daar draait goudwassen om:</p>
      <ul>
        <li>Door te <b>schudden</b> zakt het zware goud naar de bodem van de pan.</li>
        <li>Door te <b>kantelen</b> neemt het water het lichte zand mee over de rand.</li>
      </ul>
      <p>Echte goudzoekers in Zweden doen het precies zo, al eeuwenlang. Het spel volgt dezelfde vijf stappen.</p>
      <h4>1 · Zeven</h4>
      <p>Het grind gaat eerst door de zeef. Wrijf over de zeef of houd <b>Schud de zeef</b> vast. Het fijne grind valt in je pan en de grote stenen blijven liggen. Tik de stenen weg, maar kijk wel goed: een goudklompje zit eerst onder de modder en lijkt op een steen. Hoe langer je zeeft, hoe meer modder eraf spoelt en hoe meer het gaat glimmen. Tik je op een vondst, dan bewaar je hem.</p>
      <h4>2 · Klei</h4>
      <p>In het echt houdt klei het goud vast, dus die moet eerst kapot. Tik op de <b>kleiklonten</b> tot ze uit elkaar vallen en trek de <b>wortels</b> eruit. Je kunt ook <b>Kneed de klei</b> vasthouden.</p>
      <h4>3 · Schudden</h4>
      <p>Veeg snel heen en weer over de pan, houd <b>Schud</b> vast of schud je telefoon (met <b>Bewegen</b> aan). De meter <b>Goud gezakt</b> loopt dan vol. Grijze kiezels die bovenop komen te liggen, tik je eruit.</p>
      <h4>4 · Spoelen</h4>
      <p>Veeg omhoog en houd vast, houd <b>Kantel</b> vast of kantel de bovenkant van je telefoon voorover. Het water spoelt dan het lichte zand over de rand en de meter <b>Licht zand over</b> loopt leeg.</p>
      <p>Het water in de pan raakt op. <b>Schep zelf nieuw water</b>: kantel de bovenkant van je telefoon naar je toe, veeg omlaag over de pan of tik op <b>💧</b> rechtsboven op de pan. De blauwe vulling van die knop laat zien hoeveel water je nog hebt.</p>
      <p class="tip">💡 Kantel pas als <b>Goud gezakt</b> bijna vol is. Anders spoelt er goud mee. Wissel schudden en spoelen af, net als echte goudzoekers. Is alleen het zware zand nog over, tik dan op <b>Til de pan op</b>.</p>
      <h4>5 · Goud</h4>
      <p>Onderin ligt nu <b>zwart zand</b>. Dat is magnetiet, een zwaar ijzermineraal dat altijd samen met goud achterblijft. Veeg de pan opzij, zodat hij schuin staat, en tik op <b>Tik</b> (of tik tegen je telefoon als Bewegen aan staat): bij elke tik loopt het zware goud een stukje naar de hoge rand, de rand waartegen je tikt. Het zwarte zand blijft liggen. Tik op wat glinstert, of tik op <b>Zuig het zichtbare goud op</b>. Echte goudzoekers gebruiken daarvoor een knijpflesje.</p>`],
    ['👆', 'Bediening en knoppen', `
      <h4>Vegen en tikken op de pan</h4>
      <ul>
        <li><b>Tik op een lege pan</b>: je schept grind.</li>
        <li><b>Snel heen en weer vegen</b>: schudden.</li>
        <li><b>Omhoog vegen en vasthouden</b>: kantelen en spoelen. Laat je los, dan ligt de pan weer plat.</li>
        <li><b>Tikken</b>: stenen weggooien, klei fijnknijpen, wortels en kiezels eruit halen, vondsten oppakken.</li>
        <li><b>Wrijven over een steen in de zeef</b>: spoelt de modder eraf. Zo zie je of het eigenlijk een klompje is.</li>
        <li><b>Opzij vegen en tikken</b>: in de laatste stap de pan schuin zetten en het goud met tikken van het zwarte zand scheiden. Tik op de pan om hem weer plat te leggen.</li>
      </ul>
      <h4>Knoppen onder de pan</h4>
      <ul>
        <li><b>🪣 Schep grind in de zeef</b>: je begint een nieuwe pan.</li>
        <li><b>Houd vast</b>-knoppen (zeef, klei, Schud, Kantel) werken zolang je je vinger erop houdt. Je kunt ze afwisselen met vegen.</li>
        <li><b>🪨 Gooi de stenen weg</b>: in één keer alle grote stenen van de zeef. Fossielen en andere schatten bewaar je daarbij vanzelf, maar een klompje dat nog onder de modder zit niet.</li>
        <li><b>👐 Til de pan op</b>: verschijnt als het lichte zand weg is.</li>
        <li><b>🧪 Zuig het zichtbare goud op</b>: pakt alles wat je al blootgelegd hebt.</li>
        <li><b>↶ ↷</b> (alleen de XP-pan): draait de pan. De zone bovenaan is de zone waar het water overheen stroomt als je kantelt. Je kunt ook op een zone tikken om hem naar boven te draaien.</li>
        <li><b>👋 Tik</b>: verschijnt in de laatste stap als er stof tussen het zwarte zand zit en Bewegen uit staat. Houd de pan schuin (veeg hem opzij, of kantel je telefoon naar links of rechts) en tik snel, ongeveer tien keer per keer. Het zware goud loopt naar de hoge rand en verzamelt zich daar als een gouden lijn, het zwarte zand blijft liggen. Plat tikken helpt maar een beetje, schudden helpt niet. Als je de pan opzij veegt, blijft hij schuin staan, zodat je met één hand kunt tikken. Tik op de pan om hem weer plat te leggen.</li>
        <li><b>🌙 Naar huis om te slapen</b>: verschijnt laat op de avond.</li>
      </ul>
      <h4>📱 Bewegen</h4>
      <p>Met <b>Bewegen: aan</b> schud je de pan door je telefoon te schudden, en spoel je door de bovenkant voorover te kantelen. De knoppen Schud en Kantel verdwijnen dan. Vegen blijft gewoon werken. In de laatste stap kantel je de telefoon naar links of rechts en tik je met je hand tegen de zijkant, in plaats van op de knop Tik. Schudden doet in die stap niets. Op een iPhone vraagt Safari eerst om toestemming.</p>
      <h4>De balken onder de pan</h4>
      <ul>
        <li><b>Goud gezakt</b>: hoeveel van het goud al op de bodem ligt. Bij vol (goud gekleurd) kun je veilig spoelen.</li>
        <li><b>Licht zand over</b>: hoeveel licht zand er nog in de pan zit.</li>
        <li>De stappen <b>1 t/m 5</b> laten zien waar je bent.</li>
      </ul>`],
    ['🌊', 'Goudwasgoot', `
      <p>Met de <b>goudwasgoot</b> was je een hele emmer grind in één keer. De beek doet het werk: het water neemt het lichte zand mee, en het zware goud blijft achter de ribbels (de <i>riffles</i>) en in de mat liggen. Je koopt hem bij <b>IJzerwaren</b> in het dorp. Bij de beek tik je daarna op <b>Goot gebruiken</b>, en met <b>Goudpan pakken</b> wissel je weer terug.</p>
      <h4>1 · Plaatsen</h4>
      <p>Kies een plek in de beek. In ondiep water stroomt het hard, in een diepe kom juist rustig.</p>
      <h4>2 · Afstellen</h4>
      <p>Leg de inloop onder water en de goot een beetje schuin naar beneden. Met het bolletje in de waterpas zie je of hij niet naar links of rechts hangt. Leg er <b>ballast</b> op, dan schuift de stroming hem niet weg. Ligt hij goed, tik dan op <b>Zo laten staan</b>.</p>
      <h4>3 · Voeren</h4>
      <p>Vul de emmer, maak het grind nat en breek de klei: daar kan goud in vastzitten. Tik op <b>Beginnen met voeren</b>, houd <b>Materiaal toevoegen</b> ingedrukt en begin rustig. Te veel tegelijk stopt de goot vol.</p>
      <h4>4 · Uitspoelen</h4>
      <p>Is de emmer leeg, laat het water dan nog even doorlopen. Zo spoelt het laatste lichte zand weg en houd je minder over om te wassen. Je kunt ook eerst <b>Nog een emmer</b> voeren zonder de goot op te tillen. Na een paar emmers raakt hij vol en ligt er een hoop zand bij de uitloop: tik op <b>Uitloop vrijmaken</b> of ga opruimen.</p>
      <h4>5 · Opruimen</h4>
      <p>Til de goot op en spoel elk onderdeel aan <b>beide kanten</b> uit in de emmer. Heb je het grind gezeefd, kijk dan ook de zeefbak na: tussen de stenen kan een klompje liggen. Wat overblijft heet <b>concentraat</b> en gaat in je rugzak. Tik daar op <b>In de goudpan</b> om het goud eruit te wassen. Ligt er dan iets in de zeef, tik het dan aan om het te bewaren.</p>
      <h4>Kijk naar het water</h4>
      <ul>
        <li><b>Goed</b>: het water loopt rustig over de hele breedte. Licht zand trekt mee naar de uitloop en het donkere zand blijft achter de ribbels liggen.</li>
        <li><b>Het zand blijft liggen</b>: er is te weinig stroming. Leg de inloop wat lager in het water of de goot wat schuiner.</li>
        <li><b>Het water schiet erdoorheen</b>: dan spoelt fijn goud mee. Leg de goot wat vlakker of laat er minder water in.</li>
        <li><b>Het water loopt langs één kant</b>: de goot ligt scheef.</li>
        <li><b>Er ligt een hoop zand bij de uitloop</b>: maak de uitloop vrij, anders kan het water niet weg.</li>
      </ul>
      <p class="tip">💡 Houd de goot recht als je hem optilt. Hangt hij scheef, dan glijdt er zand met goud uit, en dat valt naast de emmer zolang je er nog niet boven bent.</p>
      <h4>Zwart zand</h4>
      <p>Was je concentraat met een gewone pan, dan blijft er <b>zwart zand</b> over. Daar kan nog heel fijn goud in zitten, en alleen de <b>XP-pan</b> krijgt dat eruit. Heb je die nog niet, bewaar het zwarte zand dan in je rugzak. Het is de moeite waard.</p>`],
    ['🗺️', 'De schermen', `
      <p>Bovenin zie je waar je bent, de dag en tijd, en je geld in kronen (kr). Het menu daaronder heeft vier knoppen:</p>
      <h4>Beek</h4>
      <p>Hier was je goud. Met de rij knoppen onder het plaatje kies je een andere beek waar je al een kaartje voor hebt. Elke beek heeft zijn eigen vondsten.</p>
      <h4>Dorp</h4>
      <ul>
        <li><b>Goudsmid</b>: verkoop je vondsten. De goudprijs verschilt per dag (▲ hoog, ▼ laag). Voor edelstenen en schatten krijg je altijd hetzelfde.</li>
        <li><b>IJzerwaren</b>: betere pannen geven meer vondsten per pan. Met <b>Gebruik</b> wissel je van pan. Met de grote zeef zeef je sneller, en met de loep zie je goud eerder glinsteren. Elke pan die je hebt, kun je upgraden naar een <b>grote</b> versie: meer grind, dus meer vondsten per pan, maar zeven en wassen duurt wat langer. De upgrade kost de helft van de prijs van de volgende pan. Bij de XP-pan krijg je gratis de XP-classifier: daarmee zeef je het snelst. Onder <b>Licht</b> koop je lampen voor 's avonds en 's nachts: de stormlamp, de hoofdlamp (meer goud en goudstof) en de hoofdlamp met UV (ook meer edelstenen). Er brandt er één tegelijk: kies hem met de lampknop onder de pan. De stormlamp gaat het langst mee (lampolie), de hoofdlamp korter en de UV-lamp het kortst (batterijen). Zonder reservebatterijen moet een lege hoofdlamp 20 pannen aan de oplader.</li>
        <li><b>Meubels</b>: alles voor je stuga.</li>
        <li><b>Dieren</b>: de dierenwinkel van Maja. Hier koop je voer, snacks en spullen voor Kanelbulle. Je kunt er ook gratis een hond adopteren; die eet daarna wel elke nacht mee.</li>
        <li><b>Station</b>: koop een kaartje naar een nieuwe beek.</li>
        <li><b>Loppis</b>: je eigen tweedehandskraam. Leg vondsten, oude pannen, lampen en meubels neer en kies een prijs: snel, eerlijk of hoog. Kopers komen langs terwijl je werkt en vooral 's ochtends. Vondsten hebben een kwaliteit van één tot vijf sterren; op de loppis brengt een mooie steen of een bijzonder klompje veel meer op dan bij de goudsmid.</li>
      </ul>
      <h4>Stuga</h4>
      <p>Je huisje. De kamer is breder dan je scherm: veeg naar links en rechts om alles te zien. Elk meubelstuk maakt het gezelliger (<i>mys</i>), en tevreden huisdieren ook. Het hoogste is 23 punten: 15 voor de meubels en 4 voor elk dier. Met <b>Slapen tot morgen</b> begin je een nieuwe dag.</p>
      <h4>Huisdieren</h4>
      <p>Kanelbulle de kat woont al in je stuga. In de dierenwinkel kun je er een hond bij adopteren.</p>
      <ul>
        <li><b>Eten</b>: elke nacht eet elk dier één portie uit de voorraad. In de stuga zie je voor hoeveel nachten er nog voer is. Is het op, dan wordt het dier minder tevreden.</li>
        <li><b>Aaien en snacks</b>: tik op een dier, of gebruik de knoppen in de stuga. Aaien en een snack tellen elk één keer per dag mee.</li>
        <li><b>Spullen</b>: een mand, speelgoed, een bakje en de borstel maken een dier blijvend wat tevredener. Je ziet ze terug in de kamer, en de dieren gebruiken ze ook.</li>
        <li><b>Tevredenheid</b>: verandert 's nachts een stukje. Eén vergeten dag maakt weinig uit. Een dier wordt nooit ziek en loopt nooit weg; het kijkt hooguit sip.</li>
        <li><b>De hond bij de beek</b>: een tevreden hond snuffelt af en toe een extra vondst op. Is hij heel tevreden, dan brengt hij één keer per dag een klompje terug dat je per ongeluk weggooide.</li>
      </ul>
      <h4>Rugzak</h4>
      <p>Je buidel met vondsten en hun waarde, je verzameling, je statistieken en de instellingen: taal, geluid, trillen, op je beginscherm zetten en opnieuw beginnen. Het getal op de rugzak is het aantal vondsten in je buidel.</p>`],
    ['💎', 'Wat je kunt vinden', `
      <ul>
        <li><b>Goud</b>: vijf maten, van klein naar groot: stof (spikkels), korrels, flakes, pickers en zeldzame klompjes. Hoe lichter, hoe moeilijker vast te houden: stof is het lichtst en komt het meest voor, een klompje is het zwaarst en het zeldzaamst. Een picker is een stukje dat je net met je vingers kunt oppakken. De prijs hangt af van de goudprijs van de dag. Goudstof vang je alleen met de XP-pan.</li>
        <li><b>Edelstenen</b>: granaat, bergkristal en amethist.</li>
        <li><b>Erts</b>: kopererts en ijzererts.</li>
        <li><b>Schatten</b>: een orthoceras-fossiel, een oude öre-munt, een vikingkraal en, hoog in het noorden, soms een stukje meteoriet.</li>
      </ul>
      <p>Alles wat je voor het eerst vindt, komt in je <b>verzameling</b> in de rugzak, met de Zweedse naam erbij. Vind jij ze alle dertien?</p>`],
    ['📲', 'Als app op je telefoon', `
      <p><b>iPhone:</b> tik in Safari op de deel-knop <span class="kbd">⬆︎</span> en kies <b>Zet op beginscherm</b>.</p>
      <p><b>Android:</b> tik in Chrome op <span class="kbd">⋮</span> en kies <b>Toevoegen aan startscherm</b>.</p>
      <p>Daarna start het spel als een gewone app, zonder adresbalk, en werkt het ook zonder internet. Is er een nieuwe versie, dan verschijnt er een knop om te verversen. Zie je die niet, sluit de app dan helemaal af en open hem opnieuw.</p>`],
  ],
};

const SV = {
  title: 'Hjälp',
  intro: 'Allt om spelet, guldvaskningen och knapparna. Tryck på ett ämne för att fälla ut det.',
  close: 'Stäng',
  sections: [
    ['🌲', 'Spelet', `
      <p><b>Lilla Guldbäcken</b> är ett lugnt spel. Ingen brådska, ingen tidsgräns, och du kan inte förlora något.</p>
      <ul>
        <li>Du har ärvt en tom röd stuga vid en bäck i Sverige.</li>
        <li>I bäcken <b>vaskar du grus</b> och hittar guld, ädelstenar, malm och ibland en gammal skatt.</li>
        <li>Fynden <b>säljer</b> du hos guldsmeden i byn.</li>
        <li>För pengarna köper du <b>bättre pannor</b>, <b>verktyg</b> och <b>möbler</b> till stugan.</li>
        <li>Med tåget <b>reser</b> du till nya bäckar, allt längre norrut, där guldet är rikare.</li>
      </ul>
      <h4>Dag och natt</h4>
      <p>Varje panna tar lite tid, och efter ungefär femton pannor blir det kväll. Du kan fortsätta på kvällen och natten. Sover du i stugan börjar en ny dag med ett nytt guldpris.</p>
      <h4>Sparning</h4>
      <p>Allt sparas automatiskt på den här enheten, i den här webbläsaren. En annan enhet eller webbadress börjar med en tom ryggsäck.</p>`],
    ['🥇', 'Guldvaskning: så funkar det', `
      <p>Guld är ungefär <b>19 gånger tyngre än vatten</b> och 7 gånger tyngre än vanlig sand. Det är hela hemligheten:</p>
      <ul>
        <li>När du <b>skakar</b> sjunker det tunga guldet till botten.</li>
        <li>När du <b>lutar</b> tar vattnet med sig den lätta sanden över kanten.</li>
      </ul>
      <p>Riktiga guldvaskare i Sverige gör precis så, sedan flera hundra år. Spelet följer samma fem steg.</p>
      <h4>1 · Sålla</h4>
      <p>Gruset går först genom sållet. Gnid över sållet eller håll in <b>Skaka sållet</b>. Fint grus faller ner i pannan och stora stenar blir kvar. Knacka bort stenarna, men titta noga: en guldklimp sitter först under leran och ser ut som en sten. Ju längre du sållar, desto mer lera sköljs bort och desto mer glänser den. Trycker du på ett fynd sparar du det.</p>
      <h4>2 · Lera</h4>
      <p>I verkligheten håller leran fast guldet, så den måste brytas sönder först. Tryck på <b>lerklumparna</b> tills de faller sönder och dra ut <b>rötterna</b>. Du kan också hålla in <b>Knåda leran</b>.</p>
      <h4>3 · Skaka</h4>
      <p>Svep snabbt fram och tillbaka över pannan, håll in <b>Skaka</b> eller skaka telefonen (med <b>Rörelse</b> på). Mätaren <b>Guldet har sjunkit</b> fylls då. Gråa småstenar som hamnar överst plockar du bort.</p>
      <h4>4 · Skölja</h4>
      <p>Svep uppåt och håll kvar, håll in <b>Luta</b> eller luta telefonens överkant framåt. Vattnet sköljer då den lätta sanden över kanten och mätaren <b>Lätt sand kvar</b> töms.</p>
      <p>Vattnet i pannan tar slut. <b>Ta själv nytt vatten</b>: luta telefonens överkant mot dig, svep nedåt över pannan eller tryck på <b>💧</b> uppe till höger på pannan. Den blå fyllningen i knappen visar hur mycket vatten du har kvar.</p>
      <p class="tip">💡 Luta först när <b>Guldet har sjunkit</b> är nästan full. Annars följer guldet med. Växla mellan att skaka och skölja, precis som riktiga guldvaskare. När bara den tunga sanden är kvar trycker du på <b>Lyft pannan</b>.</p>
      <h4>5 · Guld</h4>
      <p>På botten ligger nu <b>svart sand</b>. Det är magnetit, ett tungt järnmineral som alltid blir kvar tillsammans med guldet. Svep pannan åt sidan så att den lutar och tryck på <b>Knacka</b> (eller knacka mot telefonen om Rörelse är på): för varje knackning vandrar det tunga guldet en bit mot den höga kanten, den du knackar mot. Den svarta sanden ligger kvar. Tryck på det som glittrar, eller på <b>Sug upp det synliga guldet</b>. Riktiga guldvaskare använder en sugflaska till det.</p>`],
    ['👆', 'Styrning och knappar', `
      <h4>Svepa och trycka på pannan</h4>
      <ul>
        <li><b>Tryck på en tom panna</b>: du öser grus.</li>
        <li><b>Svep snabbt fram och tillbaka</b>: skaka.</li>
        <li><b>Svep uppåt och håll kvar</b>: luta och skölj. Släpper du ligger pannan plant igen.</li>
        <li><b>Tryck</b>: kasta stenar, smula lera, dra ut rötter och småstenar, plocka upp fynd.</li>
        <li><b>Gnid över en sten i sållet</b>: sköljer bort leran. Då ser du om det egentligen är en klimp.</li>
        <li><b>Svep åt sidan och knacka</b>: luta pannan i sista steget och knacka loss guldet från den svarta sanden. Tryck på pannan för att lägga den plan igen.</li>
      </ul>
      <h4>Knapparna under pannan</h4>
      <ul>
        <li><b>🪣 Ös grus i sållet</b>: du börjar en ny panna.</li>
        <li><b>Håll in</b>-knapparna (såll, lera, Skaka, Luta) verkar så länge du håller fingret på dem. Du kan växla med att svepa.</li>
        <li><b>🪨 Kasta bort stenarna</b>: alla stora stenar på en gång. Fossil och andra skatter sparas automatiskt, men en klimp som ännu ligger under leran gör det inte.</li>
        <li><b>👐 Lyft pannan</b>: visas när den lätta sanden är borta.</li>
        <li><b>🧪 Sug upp det synliga guldet</b>: tar allt du redan har frilagt.</li>
        <li><b>↶ ↷</b> (bara XP-pannan): vrider pannan. Zonen överst är den som vattnet rinner över när du lutar. Du kan också trycka på en zon för att vrida den uppåt.</li>
        <li><b>👋 Knacka</b>: visas i sista steget när det finns stoft i den svarta sanden och Rörelse är av. Håll pannan lutad (svep den åt sidan, eller luta telefonen åt vänster eller höger) och knacka snabbt, ungefär tio gånger i taget. Det tunga guldet vandrar mot den höga kanten och samlas där som en gyllene linje, den svarta sanden ligger kvar. Att knacka med pannan plan hjälper bara lite, att skaka hjälper inte. Om du sveper pannan åt sidan förblir den lutad, så att du kan knacka med en hand. Tryck på pannan för att lägga den plan igen.</li>
        <li><b>🌙 Gå hem och sov</b>: visas sent på kvällen.</li>
      </ul>
      <h4>📱 Rörelse</h4>
      <p>Med <b>Rörelse: på</b> skakar du pannan genom att skaka telefonen, och sköljer genom att luta överkanten framåt. Knapparna Skaka och Luta försvinner då. Att svepa fungerar fortfarande. I sista steget lutar du telefonen åt vänster eller höger och knackar med handen mot sidan, i stället för på knappen Knacka. Att skaka gör ingenting i det steget. På iPhone ber Safari först om lov.</p>
      <h4>Mätarna under pannan</h4>
      <ul>
        <li><b>Guldet har sjunkit</b>: hur mycket av guldet som redan ligger på botten. Full (guldfärgad) betyder att du kan skölja säkert.</li>
        <li><b>Lätt sand kvar</b>: hur mycket lätt sand som är kvar i pannan.</li>
        <li>Stegen <b>1–5</b> visar var du är.</li>
      </ul>`],
    ['🌊', 'Vaskränna', `
      <p>Med <b>vaskrännan</b> vaskar du en hel hink grus på en gång. Bäcken gör jobbet: vattnet tar med sig den lätta sanden, och det tunga guldet blir kvar bakom räfflorna och i mattan. Du köper den i <b>järnhandeln</b> i byn. Vid bäcken trycker du sedan på <b>Använd rännan</b>, och med <b>Ta vaskpannan</b> byter du tillbaka.</p>
      <h4>1 · Placera</h4>
      <p>Välj en plats i bäcken. I grunt vatten är strömmen stark, i en djup hölja är den lugn.</p>
      <h4>2 · Justera</h4>
      <p>Lägg inloppet under vattnet och låt rännan luta lite nedåt. Bubblan i vattenpasset visar om den lutar åt vänster eller höger. Lägg på <b>tyngd</b>, så flyttar strömmen den inte. När den ligger bra trycker du på <b>Låt den stå så</b>.</p>
      <h4>3 · Mata</h4>
      <p>Fyll hinken, blöt gruset och bryt leran: det kan sitta guld i den. Tryck på <b>Börja mata</b>, håll in <b>Häll i grus</b> och börja lugnt. För mycket på en gång täpper till rännan.</p>
      <h4>4 · Skölj</h4>
      <p>När hinken är tom låter du vattnet rinna en stund till. Då spolas den sista lätta sanden bort och du får mindre kvar att vaska. Du kan också mata <b>En hink till</b> utan att lyfta rännan. Efter några hinkar blir den full och det ligger en hög med sand vid utloppet: tryck på <b>Rensa utloppet</b> eller töm rännan.</p>
      <h4>5 · Töm</h4>
      <p>Lyft upp rännan och skölj ur varje del på <b>båda sidorna</b> i hinken. Har du sållat gruset, kolla sållådan också: det kan ligga en klimp bland stenarna. Det som blir kvar heter <b>koncentrat</b> och hamnar i ryggsäcken. Tryck på <b>I vaskpannan</b> där för att vaska ut guldet. Ligger det något i sållet då, tryck på det för att behålla det.</p>
      <h4>Titta på vattnet</h4>
      <ul>
        <li><b>Bra</b>: vattnet rinner lugnt över hela bredden. Lätt sand följer med mot utloppet och den mörka sanden ligger kvar bakom räfflorna.</li>
        <li><b>Sanden blir liggande</b>: strömmen är för svag. Lägg inloppet lite djupare i vattnet eller låt rännan luta lite mer.</li>
        <li><b>Vattnet skjuter igenom</b>: då följer det fina guldet med. Låt rännan luta lite mindre eller släpp in mindre vatten.</li>
        <li><b>Vattnet rinner längs ena sidan</b>: rännan ligger snett.</li>
        <li><b>Det ligger en hög med sand vid utloppet</b>: rensa utloppet, annars kommer vattnet inte undan.</li>
      </ul>
      <p class="tip">💡 Håll rännan rakt när du lyfter den. Lutar den glider det ut sand med guld i, och det hamnar bredvid hinken så länge du inte är framme över den.</p>
      <h4>Svart sand</h4>
      <p>Vaskar du koncentratet i en vanlig panna blir det <b>svart sand</b> kvar. Det kan finnas mycket fint guld i den, och bara <b>XP-pannan</b> får ut det. Har du ingen sådan än, spara den svarta sanden i ryggsäcken. Det är värt det.</p>`],
    ['🗺️', 'Skärmarna', `
      <p>Överst ser du var du är, dag och tid, och dina pengar i kronor (kr). Menyn under har fyra knappar:</p>
      <h4>Bäcken</h4>
      <p>Här vaskar du guld. Med raden under bilden byter du till en annan bäck som du redan har biljett till. Varje bäck har sina egna fynd.</p>
      <h4>Byn</h4>
      <ul>
        <li><b>Guldsmed</b>: sälj dina fynd. Guldpriset ändras varje dag (▲ högt, ▼ lågt). Ädelstenar och skatter har alltid samma pris.</li>
        <li><b>Järnhandel</b>: bättre pannor ger fler fynd per panna. Med <b>Använd</b> byter du panna. Det stora sållet går snabbare, och med luppen ser du guldet glittra tidigare. Varje panna du har kan uppgraderas till en <b>stor</b> version: mer grus, alltså fler fynd per panna, men att såll och skölja tar lite längre tid. Uppgraderingen kostar hälften av priset på nästa panna. Med XP-pannan får du XP-klassificeraren gratis: med den sållar du snabbast. Under <b>Ljus</b> köper du lampor för kväll och natt: stormlyktan, pannlampan (mer guld och guldstoft) och pannlampan med UV (även fler ädelstenar). En lampa lyser åt gången: välj den med lampknappen under pannan. Stormlyktan räcker längst (lampolja), pannlampan kortare och UV-lampan kortast (batterier). Utan reservbatterier måste en tom pannlampa laddas i 20 pannor.</li>
        <li><b>Snickare</b>: möbler till stugan.</li>
        <li><b>Djuraffär</b>: Majas djuraffär. Här köper du mat, godbitar och saker till Kanelbulle. Du kan också adoptera en hund gratis; sedan äter han varje natt.</li>
        <li><b>Station</b>: köp biljett till en ny bäck.</li>
        <li><b>Loppis</b>: ditt eget second hand-bord. Lägg fram fynd, gamla pannor, lampor och möbler och välj ett pris: snabbt, rättvist eller högt. Köpare kommer förbi medan du arbetar och mest på morgonen. Fynd har en kvalitet på en till fem stjärnor; på loppisen ger en fin sten eller en speciell klimp mycket mer än hos guldsmeden.</li>
      </ul>
      <h4>Stugan</h4>
      <p>Ditt hus. Rummet är bredare än skärmen: svep åt vänster och höger för att se allt. Varje möbel gör det mysigare, och nöjda husdjur också. Högst blir det 23 poäng: 15 för möblerna och 4 för varje djur. Med <b>Sov till i morgon</b> börjar en ny dag.</p>
      <h4>Husdjur</h4>
      <p>Katten Kanelbulle bor redan i stugan. I djuraffären kan du adoptera en hund också.</p>
      <ul>
        <li><b>Mat</b>: varje natt äter varje djur en portion ur förrådet. I stugan ser du hur många nätter maten räcker. Tar den slut blir djuret mindre nöjt.</li>
        <li><b>Klappa och godbitar</b>: tryck på ett djur, eller använd knapparna i stugan. Att klappa och en godbit räknas en gång per dag vardera.</li>
        <li><b>Saker</b>: en korg, leksaker, en skål och borsten gör ett djur lite nöjdare för alltid. Du ser dem i rummet, och djuren använder dem.</li>
        <li><b>Nöjdhet</b>: ändras lite varje natt. En glömd dag gör inte mycket. Ett djur blir aldrig sjukt och springer aldrig bort; det ser bara lite ledset ut.</li>
        <li><b>Hunden vid bäcken</b>: en nöjd hund nosar ibland upp ett extra fynd. Är han riktigt nöjd hämtar han en gång per dag tillbaka en klimp som du råkade kasta.</li>
      </ul>
      <h4>Ryggsäck</h4>
      <p>Din pung med fynd och deras värde, din samling, din statistik och inställningarna: språk, ljud, vibration, lägg på hemskärmen och börja om. Siffran på ryggsäcken är antalet fynd i pungen.</p>`],
    ['💎', 'Vad du kan hitta', `
      <ul>
        <li><b>Guld</b>: fem storlekar, från minst till störst: stoft (prickar), korn, flagor, pickers och sällsynta klimpar. Ju lättare, desto svårare att hålla kvar: stoft är lättast och vanligast, en klimp är tyngst och sällsyntast. En picker är en bit som du precis kan plocka upp med fingrarna. Priset följer dagens guldpris. Guldstoft fångar du bara med XP-pannan.</li>
        <li><b>Ädelstenar</b>: granat, bergkristall och ametist.</li>
        <li><b>Malm</b>: kopparmalm och järnmalm (magnetit).</li>
        <li><b>Skatter</b>: ortocerkalk, ett gammalt öre, en vikingapärla och, högt i norr, ibland en bit meteorit.</li>
      </ul>
      <p>Allt du hittar för första gången hamnar i din <b>samling</b> i ryggsäcken. Hittar du alla tretton?</p>`],
    ['📲', 'Som app i telefonen', `
      <p><b>iPhone:</b> tryck på dela-knappen <span class="kbd">⬆︎</span> i Safari och välj <b>Lägg till på hemskärmen</b>.</p>
      <p><b>Android:</b> tryck på <span class="kbd">⋮</span> i Chrome och välj <b>Lägg till på startskärmen</b>.</p>
      <p>Sedan startar spelet som en vanlig app, utan adressfält, och fungerar även utan internet. När det finns en ny version visas en knapp för att uppdatera. Ser du den inte, stäng appen helt och öppna den igen.</p>`],
  ],
};

const EN = {
  title: 'Help',
  intro: 'Everything about the game, gold panning and the buttons. Tap a topic to open it.',
  close: 'Close',
  sections: [
    ['🌲', 'The game', `
      <p><b>Lilla Guldbäcken</b> is a calm game. No rush, no time limit, and you can't lose anything.</p>
      <ul>
        <li>You have inherited an empty red cottage (a <i>stuga</i>, a cabin) by a stream in Sweden.</li>
        <li>In the stream you <b>pan gravel</b> and find gold, gems, ore and sometimes an old treasure.</li>
        <li>You <b>sell</b> your finds to the goldsmith in the village.</li>
        <li>With the money you buy <b>better pans</b>, <b>tools</b> and <b>furniture</b> for your stuga.</li>
        <li>By train you <b>travel</b> to new streams, further and further north, where the gold is richer.</li>
      </ul>
      <h4>Day and night</h4>
      <p>Every pan takes a little time, and after about fifteen pans evening falls. You can keep going in the evening and at night. Sleep in your stuga to start a new day with a new gold price.</p>
      <h4>Saving</h4>
      <p>Your progress is saved automatically on this device, in this browser. Another device or web address starts with an empty backpack.</p>`],
    ['🥇', 'Gold panning: how it works', `
      <p>Gold is about <b>19 times heavier than water</b> and 7 times heavier than ordinary sand. That is the whole secret:</p>
      <ul>
        <li><b>Shaking</b> makes the heavy gold sink to the bottom of the pan.</li>
        <li><b>Tilting</b> lets the water carry the light sand over the rim.</li>
      </ul>
      <p>Real prospectors in Sweden have done exactly this for centuries. The game follows the same five steps.</p>
      <h4>1 · Sieve</h4>
      <p>The gravel goes through the sieve first. Rub over the sieve or hold <b>Shake the sieve</b>. Fine gravel drops into your pan and big stones stay behind. Tap the stones away, but look closely: a gold nugget starts out under mud and looks like a stone. The longer you sieve, the more mud washes off and the more it starts to shine. Tap a find to keep it.</p>
      <h4>2 · Clay</h4>
      <p>In real life clay holds on to the gold, so it has to be broken up first. Tap the <b>clay lumps</b> until they crumble and pull out the <b>roots</b>. You can also hold <b>Knead the clay</b>.</p>
      <h4>3 · Shake</h4>
      <p>Swipe quickly side to side over the pan, hold <b>Shake</b>, or shake your phone (with <b>Motion</b> on). The <b>Gold settled</b> meter fills up. Pick out the grey pebbles that end up on top.</p>
      <h4>4 · Rinse</h4>
      <p>Swipe up and hold, hold <b>Tilt</b>, or tip the top of your phone forward. The water rinses the light sand over the rim and the <b>Light sand left</b> meter empties.</p>
      <p>The water in the pan runs out. <b>Scoop fresh water yourself</b>: tip the top of your phone towards you, swipe down over the pan or tap <b>💧</b> at the top right of the pan. The blue fill of that button shows how much water you have left.</p>
      <p class="tip">💡 Only tilt when <b>Gold settled</b> is almost full. Otherwise gold washes out too. Alternate shaking and rinsing, just like real prospectors. When only the heavy sand is left, tap <b>Lift the pan</b>.</p>
      <h4>5 · Gold</h4>
      <p>At the bottom there is now <b>black sand</b>. That is magnetite, a heavy iron mineral that always stays behind with the gold. Swipe the pan sideways so it tilts, then press <b>Tap</b> (or tap against your phone if Motion is on): with every tap the heavy gold walks a little towards the high rim, the one you tap against. The black sand stays put. Tap anything that glitters, or tap <b>Suck up the visible gold</b>. Real prospectors use a snuffer bottle for that.</p>`],
    ['👆', 'Controls and buttons', `
      <h4>Swiping and tapping the pan</h4>
      <ul>
        <li><b>Tap an empty pan</b>: scoop gravel.</li>
        <li><b>Swipe quickly side to side</b>: shake.</li>
        <li><b>Swipe up and hold</b>: tilt and rinse. Let go and the pan is level again.</li>
        <li><b>Tap</b>: throw away stones, crumble clay, pull out roots and pebbles, pick up finds.</li>
        <li><b>Rub a stone on the sieve</b>: washes the mud off. That way you see whether it is really a nugget.</li>
        <li><b>Swipe sideways and tap</b>: tilt the pan in the last step and tap the gold free from the black sand. Tap the pan to level it again.</li>
      </ul>
      <h4>The buttons under the pan</h4>
      <ul>
        <li><b>🪣 Scoop gravel into the sieve</b>: start a new pan.</li>
        <li><b>Hold</b> buttons (sieve, clay, Shake, Tilt) work for as long as your finger stays on them. You can mix them with swiping.</li>
        <li><b>🪨 Toss the stones</b>: all the big stones at once. Fossils and other treasures are kept automatically, but a nugget that is still under the mud is not.</li>
        <li><b>👐 Lift the pan</b>: appears once the light sand is gone.</li>
        <li><b>🧪 Suck up the visible gold</b>: collects everything you have uncovered.</li>
        <li><b>↶ ↷</b> (XP pan only): turns the pan. The zone at the top is the one the water flows over when you tilt. You can also tap a zone to turn it to the top.</li>
        <li><b>👋 Tap</b>: appears in the last step when there is dust in the black sand and Motion is off. Keep the pan tilted (swipe it sideways, or tilt your phone left or right) and tap quickly, about ten times in a row. The heavy gold walks to the high rim and gathers there as a golden line, the black sand stays put. Tapping with the pan level only helps a little, shaking does not help. When you swipe the pan sideways it stays tilted, so you can tap with one hand. Tap the pan to level it again.</li>
        <li><b>🌙 Go home to sleep</b>: appears late in the evening.</li>
      </ul>
      <h4>📱 Motion</h4>
      <p>With <b>Motion: on</b> you shake the pan by shaking your phone, and rinse by tipping its top forward. The Shake and Tilt buttons then disappear. Swiping still works. In the last step you tilt your phone left or right and tap its side with your hand, instead of using the Tap button. Shaking does nothing in that step. On an iPhone, Safari asks for permission first.</p>
      <h4>The meters under the pan</h4>
      <ul>
        <li><b>Gold settled</b>: how much of the gold is already on the bottom. Full (gold coloured) means rinsing is safe.</li>
        <li><b>Light sand left</b>: how much light sand is still in the pan.</li>
        <li>Steps <b>1–5</b> show where you are.</li>
      </ul>`],
    ['🌊', 'Sluice box', `
      <p>With the <b>sluice box</b> you wash a whole bucket of gravel at once. The stream does the work: the water carries the light sand away, and the heavy gold stays behind the riffles and in the mat. You buy it at <b>Hardware</b> in the village. At the stream, tap <b>Use the sluice box</b>, and tap <b>Take the gold pan</b> to switch back.</p>
      <h4>1 · Place</h4>
      <p>Pick a spot in the stream. Shallow water runs fast, a deep pool moves slowly.</p>
      <h4>2 · Adjust</h4>
      <p>Set the inlet under water and let the box slope down a little. The bubble in the spirit level shows whether it leans left or right. Put <b>ballast</b> on it, so the current can't push it out of place. When it sits right, tap <b>Leave it like this</b>.</p>
      <h4>3 · Feed</h4>
      <p>Fill the bucket, wet the gravel and break the clay: there may be gold stuck in it. Tap <b>Start feeding</b>, hold <b>Add material</b> and start gently. Too much at once clogs the box.</p>
      <h4>4 · Rinse</h4>
      <p>When the bucket is empty, let the water run a little longer. The last light sand washes away and you have less left to pan. You can also feed <b>Another bucket</b> without lifting the box. After a few buckets it fills up and a heap of sand lies at the outlet: tap <b>Clear the outlet</b> or clean up.</p>
      <h4>5 · Clean up</h4>
      <p>Lift the box out and rinse every part on <b>both sides</b> into the bucket. If you sieved the gravel, check the sieve tray too: there may be a nugget among the stones. What is left is called <b>concentrate</b> and goes into your backpack. Tap <b>Into the pan</b> there to wash out the gold. If something is lying in the sieve then, tap it to keep it.</p>
      <h4>Watch the water</h4>
      <ul>
        <li><b>Good</b>: the water runs calmly across the whole width. Light sand moves along to the outlet and the dark sand stays behind the riffles.</li>
        <li><b>The sand stays put</b>: there is too little flow. Set the inlet a little deeper in the water or give the box a bit more slope.</li>
        <li><b>The water shoots through</b>: fine gold goes with it. Give the box a bit less slope or let in less water.</li>
        <li><b>The water runs along one side</b>: the box is leaning.</li>
        <li><b>There is a heap of sand at the outlet</b>: clear the outlet, or the water can't get away.</li>
      </ul>
      <p class="tip">💡 Keep the box level when you lift it. If it leans, sand with gold in it slides out, and that lands beside the bucket until you are above it.</p>
      <h4>Black sand</h4>
      <p>If you wash concentrate in a regular pan, <b>black sand</b> is left over. There may still be very fine gold in it, and only the <b>XP pan</b> can get that out. If you don't have one yet, keep the black sand in your backpack. It is worth it.</p>`],
    ['🗺️', 'The screens', `
      <p>At the top you see where you are, the day and time, and your money in kronor (kr). The menu below has four buttons:</p>
      <h4>Stream</h4>
      <p>This is where you pan. The row under the picture switches to another stream you already have a ticket for. Every stream has its own finds.</p>
      <h4>Village</h4>
      <ul>
        <li><b>Goldsmith</b>: sell your finds. The gold price changes daily (▲ high, ▼ low). Gems and treasures always fetch the same.</li>
        <li><b>Hardware</b>: better pans give more finds per pan. Tap <b>Use</b> to switch pans. The big sieve is faster, and with the loupe you see gold glitter sooner. Every pan you own can be upgraded to a <b>large</b> version: more gravel, so more finds per pan, but sieving and washing take a bit longer. The upgrade costs half the price of the next pan. The XP pan comes with a free XP classifier: it sieves the fastest. Under <b>Light</b> you buy lamps for the evening and night: the storm lantern, the head torch (more gold and gold dust) and the head torch with UV (more gems too). One lamp burns at a time: choose it with the lamp button under the pan. The storm lantern lasts longest (lamp oil), the head torch shorter and the UV torch shortest (batteries). Without spare batteries an empty head torch has to charge for 20 pans.</li>
        <li><b>Furniture</b>: everything for your stuga.</li>
        <li><b>Pets</b>: Maja's pet shop. Buy food, treats and things for Kanelbulle here. You can also adopt a dog for free; after that he eats every night.</li>
        <li><b>Station</b>: buy a ticket to a new stream.</li>
        <li><b>Flea market</b>: your own second-hand stall. Put out finds, old pans, lamps and furniture and choose a price: quick, fair or high. Buyers come by while you work and mostly in the morning. Finds have a quality of one to five stars; at the flea market a fine stone or a special nugget fetches much more than at the goldsmith.</li>
      </ul>
      <h4>Cabin</h4>
      <p>Your cottage. The room is wider than your screen: swipe left and right to see it all. Every piece of furniture makes it cosier (<i>mys</i>), and so do happy pets. The maximum is 23 points: 15 for the furniture and 4 for each pet. <b>Sleep until morning</b> starts a new day.</p>
      <h4>Pets</h4>
      <p>Kanelbulle the cat already lives in your cabin. At the pet shop you can adopt a dog as well.</p>
      <ul>
        <li><b>Food</b>: every night each pet eats one portion from the supply. In the cabin you can see how many nights the food will last. When it runs out, the pet becomes less happy.</li>
        <li><b>Petting and treats</b>: tap a pet, or use the buttons in the cabin. Petting and a treat each count once a day.</li>
        <li><b>Things</b>: a basket, toys, a bowl and the brush make a pet a little happier for good. You can see them in the room, and the pets use them.</li>
        <li><b>Happiness</b>: changes a little every night. One forgotten day hardly matters. A pet never gets ill and never runs away; at worst it looks glum.</li>
        <li><b>The dog at the stream</b>: a happy dog sometimes sniffs out an extra find. When he is very happy, once a day he brings back a nugget you threw away by accident.</li>
      </ul>
      <h4>Backpack</h4>
      <p>Your pouch of finds and their value, your collection, your stats and the settings: language, sound, vibration, add to home screen and start over. The number on the backpack is how many finds are in your pouch.</p>`],
    ['💎', 'What you can find', `
      <ul>
        <li><b>Gold</b>: five sizes, from small to large: dust (specks), grains, flakes, pickers and rare nuggets. The lighter it is, the harder to hold on to: dust is the lightest and most common, a nugget is the heaviest and rarest. A picker is a piece you can just pick up with your fingers. The price follows the gold price of the day. You can only catch gold dust with the XP pan.</li>
        <li><b>Gems</b>: garnet, rock crystal and amethyst.</li>
        <li><b>Ore</b>: copper ore and iron ore.</li>
        <li><b>Treasures</b>: an orthoceras fossil, an old öre coin, a Viking bead and, far up north, sometimes a piece of meteorite.</li>
      </ul>
      <p>Everything you find for the first time goes into your <b>collection</b> in the backpack, with its Swedish name. Can you find all thirteen?</p>`],
    ['📲', 'As an app on your phone', `
      <p><b>iPhone:</b> in Safari tap the share button <span class="kbd">⬆︎</span> and choose <b>Add to Home Screen</b>.</p>
      <p><b>Android:</b> in Chrome tap <span class="kbd">⋮</span> and choose <b>Add to Home screen</b>.</p>
      <p>The game then starts like a normal app, without an address bar, and also works offline. When there is a new version a button appears to refresh. If you don't see it, close the app completely and open it again.</p>`],
  ],
};

const HELP = { nl: NL, sv: SV, en: EN };

export function helpHtml(lang) {
  const h = HELP[lang] || NL;
  return `<div class="help">
    <h2>❓ ${h.title}</h2>
    <p class="muted">${h.intro}</p>
    ${h.sections.map(([ico, title, body], i) => `<details${i === 0 ? ' open' : ''}><summary><span aria-hidden="true">${ico}</span> ${title}</summary><div class="help-body">${body}</div></details>`).join('')}
    <button class="btn primary wide" data-close>${h.close}</button>
  </div>`;
}

export const helpLabel = (lang) => (HELP[lang] || NL).title;
