// Golden set of the sentence parts (decision 0095): forty-nine sentences analysed by hand, by the rules
// of the prompt (supabase/functions/_shared/analysis-prompt.ts). The trial of the library job
// (scripts/sentence-parts.ts trial) asks each model for them and scores its answers. Written for
// this set; none comes from a user or from the prompt's examples.
//
// Notation: [English, Turkish, parts]; a part is "role:English=Turkish", parts are joined with
// " / ", the pieces of a part that is cut in two with "+"; nothing after "=": Turkish leaves it out.
import type { PartWords } from '../../supabase/functions/_shared/sentence-parts.ts';

const GOLDEN: readonly (readonly [en: string, tr: string, parts: string])[] = [
  // to be, linking verbs, there is
  ['The old bridge is very narrow.', 'Eski köprü çok dar.', 's:The old bridge=Eski köprü / v:is very narrow=çok dar'],
  ['My uncle was a sailor for twenty years.', 'Amcam yirmi yıl denizcilik yaptı.', 's:My uncle=Amcam / v:was a sailor=denizcilik yaptı / z:for twenty years=yirmi yıl'],
  ['The children looked tired after the trip.', 'Çocuklar geziden sonra yorgun görünüyordu.', 's:The children=Çocuklar / v:looked tired=yorgun görünüyordu / z:after the trip=geziden sonra'],
  ['There are two windows in the kitchen.', 'Mutfakta iki pencere var.', 'v:There are=var / s:two windows=iki pencere / y:in the kitchen=Mutfakta'],
  ['The keys are on the table.', 'Anahtarlar masanın üstünde.', 's:The keys=Anahtarlar / v:are on the table=masanın üstünde'],
  ['It was not easy.', 'Kolay değildi.', 's:It= / v:was not easy=Kolay değildi'],
  // simple clauses, objects
  ['Maria bought fresh bread yesterday.', 'Maria dün taze ekmek aldı.', 's:Maria=Maria / v:bought=aldı / o:fresh bread=taze ekmek / z:yesterday=dün'],
  ['Our neighbours grow tomatoes in their garden.', 'Komşularımız bahçelerinde domates yetiştiriyor.', 's:Our neighbours=Komşularımız / v:grow=yetiştiriyor / o:tomatoes=domates / y:in their garden=bahçelerinde'],
  ['He speaks three languages.', 'Üç dil konuşuyor.', 's:He= / v:speaks=konuşuyor / o:three languages=Üç dil'],
  ['The teacher explained the rule again.', 'Öğretmen kuralı tekrar açıkladı.', 's:The teacher=Öğretmen / v:explained=açıkladı / o:the rule=kuralı / z:again=tekrar'],
  // indirect objects, place and direction
  ['My father told us a funny story.', 'Babam bize komik bir hikâye anlattı.', 's:My father=Babam / v:told=anlattı / y:us=bize / o:a funny story=komik bir hikâye'],
  ['She sent a letter to her sister.', 'Kız kardeşine bir mektup gönderdi.', 's:She= / v:sent=gönderdi / o:a letter=bir mektup / y:to her sister=Kız kardeşine'],
  ['The bus stops in front of the museum.', 'Otobüs müzenin önünde durur.', 's:The bus=Otobüs / v:stops=durur / y:in front of the museum=müzenin önünde'],
  ['They returned from Ankara on Monday.', 'Pazartesi günü Ankara’dan döndüler.', 's:They= / v:returned=döndüler / y:from Ankara=Ankara’dan / z:on Monday=Pazartesi günü'],
  ['The cat jumped onto the roof.', 'Kedi çatıya atladı.', 's:The cat=Kedi / v:jumped=atladı / y:onto the roof=çatıya'],
  ['We waited for the train.', 'Treni bekledik.', 's:We= / v:waited=bekledik / o:for the train=Treni'],
  // time, manner, reason, company
  ['Every evening, my grandmother drinks tea with her friends.', 'Büyükannem her akşam arkadaşlarıyla çay içer.', 'z:Every evening=her akşam / s:my grandmother=Büyükannem / v:drinks=içer / o:tea=çay / z:with her friends=arkadaşlarıyla'],
  ['He opened the box carefully.', 'Kutuyu dikkatle açtı.', 's:He= / v:opened=açtı / o:the box=Kutuyu / z:carefully=dikkatle'],
  ['The shop closed because of the storm.', 'Dükkân fırtına yüzünden kapandı.', 's:The shop=Dükkân / v:closed=kapandı / z:because of the storm=fırtına yüzünden'],
  ['She often walks to work.', 'Sık sık işe yürüyerek gider.', 's:She= / z:often=Sık sık / v:walks=yürüyerek gider / y:to work=işe'],
  ['We used an old map to find the village.', 'Köyü bulmak için eski bir harita kullandık.', 's:We= / v:used=kullandık / o:an old map=eski bir harita / z:to find the village=Köyü bulmak için'],
  // verb groups
  ['I have never seen such a tall tree.', 'Hiç bu kadar uzun bir ağaç görmedim.', 's:I= / v:have+seen=görmedim / z:never=Hiç / o:such a tall tree=bu kadar uzun bir ağaç'],
  ['You should turn off the lights.', 'Işıkları kapatmalısın.', 's:You= / v:should turn off=kapatmalısın / o:the lights=Işıkları'],
  ['He picked the coins up slowly.', 'Bozuk paraları yavaşça topladı.', 's:He= / v:picked+up=topladı / o:the coins=Bozuk paraları / z:slowly=yavaşça'],
  ['The company is going to build a new factory next year.', 'Şirket gelecek yıl yeni bir fabrika kuracak.', 's:The company=Şirket / v:is going to build=kuracak / o:a new factory=yeni bir fabrika / z:next year=gelecek yıl'],
  ['We couldn’t find the entrance.', 'Girişi bulamadık.', 's:We= / v:couldn’t find=bulamadık / o:the entrance=Girişi'],
  ['The house was built in 1920.', 'Ev 1920 yılında yapıldı.', 's:The house=Ev / v:was built=yapıldı / z:in 1920=1920 yılında'],
  // questions and commands
  ['Did you lock the door?', 'Kapıyı kilitledin mi?', 'v:Did+lock=kilitledin mi / s:you= / o:the door=Kapıyı'],
  ['Where does your brother live?', 'Erkek kardeşin nerede yaşıyor?', 'y:Where=nerede / v:does+live=yaşıyor / s:your brother=Erkek kardeşin'],
  ['What will they do tomorrow?', 'Yarın ne yapacaklar?', 'o:What=ne / v:will+do=yapacaklar / s:they= / z:tomorrow=Yarın'],
  ['Please close the window.', 'Lütfen pencereyi kapat.', 'z:Please=Lütfen / v:close=kapat / o:the window=pencereyi'],
  // more than one clause
  ['The rain stopped, and the birds began to sing.', 'Yağmur durdu ve kuşlar ötmeye başladı.', 's:The rain=Yağmur / v:stopped=durdu / s:the birds=kuşlar / v:began to sing=ötmeye başladı'],
  ['When the lights went out, everyone became quiet.', 'Işıklar sönünce herkes sessizleşti.', 'z:When the lights went out=Işıklar sönünce / s:everyone=herkes / v:became quiet=sessizleşti'],
  ['I called him, but he didn’t answer.', 'Onu aradım ama cevap vermedi.', 's:I= / v:called=aradım / o:him=Onu / s:he= / v:didn’t answer=cevap vermedi'],
  ['If you need help, you can call this number.', 'Yardıma ihtiyacın olursa bu numarayı arayabilirsin.', 'z:If you need help=Yardıma ihtiyacın olursa / s:you= / v:can call=arayabilirsin / o:this number=bu numarayı'],
  ['Tom stayed at home because his leg hurt.', 'Tom evde kaldı çünkü bacağı ağrıyordu.', 's:Tom=Tom / v:stayed=kaldı / y:at home=evde / z:because his leg hurt=çünkü bacağı ağrıyordu'],
  ['The woman who lives upstairs plays the violin.', 'Üst katta oturan kadın keman çalıyor.', 's:The woman who lives upstairs=Üst katta oturan kadın / v:plays=çalıyor / o:the violin=keman'],
  ['She smiled and gave the boy an apple.', 'Gülümsedi ve çocuğa bir elma verdi.', 's:She= / v:smiled=Gülümsedi / v:gave=verdi / y:the boy=çocuğa / o:an apple=bir elma'],
  ['Although the hotel was cheap, the rooms were clean.', 'Otel ucuz olmasına rağmen odalar temizdi.', 'z:Although the hotel was cheap=Otel ucuz olmasına rağmen / s:the rooms=odalar / v:were clean=temizdi'],
  ['Scientists found water under the ice while they were studying the lake.', 'Bilim insanları gölü incelerken buzun altında su buldu.', 's:Scientists=Bilim insanları / v:found=buldu / o:water=su / y:under the ice=buzun altında / z:while they were studying the lake=gölü incelerken'],
  // short forms: cut at the apostrophe when the subject is in them
  ['It’s raining again.', 'Yine yağmur yağıyor.', 's:It= / v:’s raining=yağmur yağıyor / z:again=Yine'],
  ["They've sold their car.", 'Arabalarını sattılar.', "s:They= / v:'ve sold=sattılar / o:their car=Arabalarını"],
  ["There's a letter on the desk.", 'Masada bir mektup var.', "v:There's=var / s:a letter=bir mektup / y:on the desk=Masada"],
  // passive with its doer, a question, the Turkish question decides
  ['This letter was written by my grandfather.', 'Bu mektup büyükbabam tarafından yazıldı.', 's:This letter=Bu mektup / v:was written=yazıldı / z:by my grandfather=büyükbabam tarafından'],
  ["Why didn't you wait for me?", 'Beni neden beklemedin?', "z:Why=neden / v:didn't+wait=beklemedin / s:you= / o:for me=Beni"],
  ['These plants need water.', 'Bu bitkiler suya ihtiyaç duyuyor.', 's:These plants=Bu bitkiler / v:need=ihtiyaç duyuyor / y:water=suya'],
  // clauses as one part
  ['She said that he was late.', 'Onun geç kaldığını söyledi.', 's:She= / v:said=söyledi / o:that he was late=Onun geç kaldığını'],
  ['I know where the key is.', 'Anahtarın nerede olduğunu biliyorum.', 's:I= / v:know=biliyorum / o:where the key is=Anahtarın nerede olduğunu'],
  ['We stayed inside because it was cold.', 'Hava soğuk olduğu için içeride kaldık.', 's:We= / v:stayed=kaldık / y:inside=içeride / z:because it was cold=Hava soğuk olduğu için'],
];

export interface GoldenSentence {
  en: string;
  tr: string;
  words: PartWords[];
}

const pieces = (s: string) => (s ? s.split('+') : []);

export const PARTS_GOLDEN: readonly GoldenSentence[] = GOLDEN.map(([en, tr, parts]) => ({
  en,
  tr,
  words: parts.split(' / ').map((p) => {
    const m = /^([svoyz]):([^=]+)=(.*)$/.exec(p);
    if (!m) throw new Error(`golden part: ${p}`);
    return { role: m[1]!, en: pieces(m[2]!), tr: pieces(m[3]!) };
  }),
}));
