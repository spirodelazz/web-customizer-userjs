// ==UserScript==
// @name         网页助手 · 验证码 OCR
// @namespace    https://github.com/spirodelazz/web-customizer-userjs#ocr
// @version      2.60.0
// @description  在网页内本地识别验证码文字：基于 PaddlePaddle PP-OCRv6_tiny_rec（ModelScope PP-OCRv6_tiny_rec_onnx）ONNX 模型在浏览器中离线推理，支持点选图片 / 画布、拖入或选择图片、识别剪贴板图片，结果一键复制或填入输入框。
// @author       spirodelazz
// @homepageURL  https://github.com/spirodelazz/web-customizer-userjs
// @supportURL   https://github.com/spirodelazz/web-customizer-userjs/issues
// @source       https://github.com/spirodelazz/web-customizer-userjs/
// @downloadURL  https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-ocr.user.js
// @updateURL    https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-ocr.user.js
// @match        *://*/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      www.modelscope.cn
// @connect      huggingface.co
// @connect      cdn.jsdelivr.net
// @connect      *
// @require      https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/ort.wasm.min.js
// @license      MIT
// ==/UserScript==
/* global ort */
(function () {
  "use strict";

  /* ============================================================
   * 一、模型与常量
   * ------------------------------------------------------------
   * 识别模型：PaddlePaddle/PP-OCRv6_tiny_rec_onnx（PP-OCRv6_tiny_rec）
   * 只做单行文字识别（CTC），无需文字检测模型；验证码通常是单行文本。
   * ============================================================ */
  const MODEL_SOURCE = "PaddlePaddle/PP-OCRv6_tiny_rec_onnx";
  const MODEL_URLS = [
    "https://www.modelscope.cn/api/v1/models/PaddlePaddle/PP-OCRv6_tiny_rec_onnx/repo?Revision=master&FilePath=inference.onnx",
    "https://huggingface.co/PaddlePaddle/PP-OCRv6_tiny_rec_onnx/resolve/main/inference.onnx"
  ];
  const ORT_VERSION = "1.18.0";
  const ORT_DIST = "https://cdn.jsdelivr.net/npm/onnxruntime-web@" + ORT_VERSION + "/dist/";
  const REC_HEIGHT = 48;
  const REC_MIN_WIDTH = 320;
  const REC_MAX_WIDTH = 3200;
  const MODEL_CACHE_KEY = "model:pp-ocrv6-tiny-rec:9ef676d6";
  // PostProcess.CTCLabelDecode.character_dict（来自 inference.yml，PP-OCRv6_tiny_rec · Apache-2.0），
  // 索引 0 为 blank，末尾追加空格
  const DICT = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz¢£¤¥¦§¨©ª«¬®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿĀāĂăĄąĆćĈĉĊċČčĎďĐđĒēĔĕĖėĘęĚěĜĝĞğĠġĢģĤĥĦħĨĩĪīĬĭĮįİıĲĳĴĵĶķĸĹĺĻļĽľĿŀŁłŃńŅņŇňŉŊŋŌōŎŏŐőŒœŔŕŖŗŘřŚśŜŝŞşŠšŢţŤťŦŧŨũŪūŬŭŮůŰűŲųŴŵŶŷŸŹźŻżŽžſƒΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρστυφχψωϕϵẠồ–—―‖‘’“”†‡•‥…‰′″※⁎⁰⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₒ₠₡₤₧₩₪₫€₭₮₱₹₺₽₿℃℉ℎℏℑ℘ℜ™℧Åℵℶℷℸℹ⅀ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩⅪⅫⅰⅱⅲⅳⅴⅵⅶⅷⅸⅹⅺⅻ←↑→↓↔↕↖↗↘↙⇐⇑⇒⇓⇔⇕∀∂∃∅∆∇∈∉∏∑−∓∕∙√∝∞∠∥∧∨∩∪∫∬∮∴∵∶∷∼∽≈≌≒≠≡≤≥≦≧≪≫≮≯⊂⊃⊆⊇⊊⊋⊕⊗⊙⊥⋅①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳■□▲△▶▼▽◀◆◇○◎●☀☁☂★☆☎☐☑☒☔☕☠♀♂♠♡♣♤♥♦♻⚓⚠⚡✓✔✕✖✘✚✠✨✳✴✶✽❄❌❎❓❤　、。々〆〇〈〉《》「」『』【】〒〔〕〖〗〜〰〵〽㈱㊗㊙一丁七丄万丈三上下不与丐丑专且丕世丘丙业丛东丝丞両丢两严丧个丫中丰串临丸丹为主丼丽举丿乂乃久么义之乌乍乎乏乐乒乓乔乖乘乙乜九乞也习乡书买乱乳乸乾了予争事二亍于亏云互亓五井亘亚些亜亞亟亡亢交亥亦产亨亩享京亭亮亲亳亵人亿什仁仃仄仅仆仇今介仍从仑仓仔仕他仗付仙仝仞仟仡代令以仨仪们仰仲件价仺任份仿企伈伉伊伍伎伏伐休众优伙会伞伟传伤伦伪伫伯估伱伴伶伸伺似伽佃但位低住佐佑体何佗佘余佚佛作佝佞佟你佣佤佧佩佬佯佰佳佶佼使侃侄來侈例侍侏侑侗供依侠侣侥侦侧侨侩侬侮侯侵便係促俄俊俎俏俐俑俗俘俚保俞俟信俨俩俪俫俬俭修俯俱俵俸俺俾倆倉個倌倍倏們倒倔倘候倚倜借倡倦倩倪倫倬倭债值倾偃假偈偉偌偎偏偕做停健偶偷偻偽偿傀傅傈傍備傢傣傥储傩催傲傳傷傻像僑僚僧僳僵價僻儀億儋儒儡儥優儱儿兀允元兄充兆先光克免兑兒兔兖党兜兢入內全兩八公六兮兰共关兴兵其具典兹养兼兽兿冀内冈冉册再冏冒冕冗写冚军农冠冢冤冥冬冮冯冰冲决况冶冷冻冼冽净凄准凇凈凉凋凌凍减凑凖凛凝几凡凤処凬凭凯凰凱凳凶凸凹出击函凿刀刁刂刃分切刈刊刍刑划列刘则刚创初删判刨利刪别刮到制刷券刹刺刻刿剁剂剃削剌前剎剐剑剔剖剡剥剧剩剪副割創剽剿劇劈劉劍劑力劝办功加务劣动助努劫劭励劲劳劵劾势勁勃勅勇勉勋勐勑勒動勘務勝募勤勰勺勾勿匀包匆匈匋匍匐匕化北匙匝匠匡匣匪匮匯匹区医匾匿區十千卅升午卉半华协卑卒卓協单卖南博卜卞卟占卡卢卤卦卧卫卯印危即却卵卷卸卿厂厄厅历厉压厌厍厕厘厚厝原厢厥厦厨厩厮去县叁参參又叉及友双反发叔取受变叙叛叟叠叢口古句另叨叩只叫召叭叮可台叱史右叶号司叹叻叼叽吁吃各吆合吉吊吋同名后吏吐向吒吓吕吖吗君吝吞吟吠吡否吧吨吩含听吭吮启吱吲吴吵吸吹吻吼吾呀呃呆呈告呋呐呓呕呗员呙呛呜呢呤呦周呱味呵呷呸呻呼命咀咂咄咅咆咋和咎咏咐咒咔咕咖咙咚咛咣咤咦咧咨咩咪咫咬咭咯咱咳咸咻咽咿哀品哄哆哇哈哉哌响哎哑哒哓哔哗哚哝哞哟員哥哦哧哨哩哪哭哮哲哺哼哽唁唆唇唉唏唐唑唔唘唛唠唢唤唧唬售唯唰唱唳唷唻唾啃啄商啉啊問啓啕啖啜啟啡啤啥啦啧啪啫啬啮啰啵啶啸啻啼啾喀喂喃善喆喇喉喊喋喏喔喘喙喜喝喧喫喬單喰喱喳喵喷喹喻喽嗅嗉嗑嗒嗓嗔嗖嗜嗝嗞嗟嗡嗣嗤嗦嗨嗪嗬嗮嗯嗲嗳嗷嗽嘀嘈嘉嘌嘎嘘嘛嘞嘟嘢嘣嘤嘧嘬嘱嘲嘴嘶嘹嘻嘿噌噎噗噜噢噤器噩噪噬噱噶噻噼嚎嚏嚒嚓嚞嚣嚷嚼囊囍囔囗囚四回囟因囡团囤园困囱围囹固国图囿圃圆圈國圍園圖圗團圜土圣圧在圩圭地圳圹场圻圾址坂均坊坋坍坎坏坐坑块坚坛坝坞坟坠坡坤坦坨坩坪坫坭坯坳坶坷坻垂垃垄型垌垒垓垚垛垟垠垡垢垣垦垩垫垭垮垸埂埃埋埌城埔埕埗埚域埠埭執培基堀堂堃堆堇堑堕堡堤堪堰報場堵堷塊塌塍塑塔塗塘塞填塬塾境墅墉墊墒墓墙增墟墨墩壁壅壇壐壑壓壕壤士壬壮声壳壴壶壹壽夀处夆备夋夌复夏夔夕外夙多夜够夢夥大天太夫夬夭央夯失头夷夸夹夺奂奄奇奈奉奋奎奏契奓奔奕奖套奘奚奠奢奥奧女奴奶奸她好如妃妄妆妇妈妊妍妒妓妖妗妙妝妞妤妥妨妩妪妫妮妯妲妳妹妻妾姆姊始姌姐姑姒姓委姗姘姚姜姝姣姥姨姬姹姻姿威娃娄娅娆娇娈娉娌娑娓娘娜娟娠娣娥娩娱娲娴娶娼娽婀婆婉婊婕婚婢婦婧婪婴婵婶婷婺婿媄媒媚媛媲媳媽媾嫁嫂嫉嫌嫒嫔嫖嫚嫡嫣嫦嫩嬉嬗嬰嬴嬷孃子孑孓孔孕孖字存孙孚孛孜孝孟孢季孤学孩孪孫孬孰孳孵學孺孽宁它宄宅宇守安宋完宏宓宕宗官宙定宛宜宝实宠审客宣室宥宦宪宫宰害宴宵家宸容宽宾宿寂寄寅密寇富寐寒寓寕寝寞察寡寤寥實寧寨寫寬寮寰寳寵寶寸对寺寻导対寿封専尃射将將專尉尊對導小少尓尔尕尖尘尙尚尝尤尧尬就尴尷尸尹尺尻尼尽尾尿局屁层居屆屈屉届屋屌屎屏屐屑展属屠屡層履屯山屹屿岁岂岌岐岑岔岖岗岘岙岚岛岢岩岫岭岱岳岷岸岽岿峁峄峋峒峙峡峤峥峦峨峩峪峭峯峰島峻崂崃崆崇崋崎崔崖崛崤崧崩崬崭崮崴崽嵇嵊嵋嵌嵐嵘嵩嵬嵯嶂嶙嶪嶺嶽巅巍川州巡巢工左巧巨巩巫差巯己已巳巴巷巽巾币市布帅帆师希帏帐帑帕帖帘帚帛帜帝帥带帧師席帮帯帰帶帷常帼帽幂幄幅幌幔幕幚幛幡幢干平年并幸幹幺幻幼幽广庄庆庇床序庐库应底庖店庙庚府庞废庠庥度座庫庭庵庶康庸庹庾廉廊廓廖廚廠廣廰廳延廷建廿开异弃弄弈弊弋弍式弑弓引弗弘弛弟张弥弦弧弩弭弯弱張強弹强弼彈彐归当录彗彝形彤彦彧彩彪彬彭彰影彳彷役彻彼往征径待徇很徉徊律後徐徒徕得徘徙徜御徨復循微徳徵德徹徽心必忆忌忍忏忐忑忒忖志忘忙応忠忡忧快忱念忻忽忿怀态怂怅怆怎怏怒怔怕怖怜思怠怡急怦性怨怪怯总恂恃恋恍恐恒恕恙恢恣恤恨恩恪恬恭息恰恳恶恸恹恺恻恼恽恿悄悅悉悌悍悔悖悚悟悠患悦您悬悯悱悲悴悵悶悸悻悼情惆惊惋惑惕惘惚惜惟惠惦惧惨惩惫惬惭惮惯惰想惴惶惹惺愁愈愉意愕愚愛感愣愤愧愫愿慈態慌慎慑慕慢慧慨慰慵慶慷憋憎憔憧憨憩憬憶憾懂懈應懊懋懒懦懵懷懿戀戈戊戋戌戍戎戏成我戒或战戚戛戟戢截戬戮戳戴戶户戾房所扁扇扈扉手才扎扑扒打扔托扙扛扞扣扦执扩扪扫扬扭扮扯扰扳扶批扼找承技抄抉把抑抒抓投抖抗折抚抛抠抡抢护报抨披抬抱抵抹抻押抽抿拂拄担拆拇拈拉拌拍拎拐拒拓拔拖拗拘拙拚招拜拟拢拣拥拦拧拨择括拭拮拯拱拳拴拷拼拽拾拿持挂指按挎挑挖挚挛挝挞挟挠挡挣挤挥挨挪挫振挲挺挽捂捅捆捉捋捌捍捎捏捐捕捞损捡换捣捧据捲捶捷捺捻掀掂掇授掉掊掌掏掐排掖掘掠探掣接控推掩措掬掰掳掴掷掸掺揉揍描提插揖揚換握揣揩揪揭援揸揽搀搁搂搅損搏搐搓搔搜搞搪搬搭搴携搽摁摄摆摇摈摊摒摔摘摞摧摩摸摹撂撃撅撇撑撒撕撞撤撩撬播撮撰撵撷撸撻撼擀擂擅操擎擒擘據擞擢擦攀攒攘攝攥攫支收攸改攻放政故效敌敏救敕敖教敛敝敞敟敢散敦敬数敲整敷數文斋斌斐斑斓斗料斛斜斟斡斤斥斧斩断斯新方於施旁旅旋旌旎族旖旗无既日旦旧旨早旬旭旮旯旱时旷旸旺昀昂昆昇昊昌明昏易昔昕昙昝星映春昧昨昭是昱昴昵昶昼显晁時晃晋晌晏晒晓晔晕晖晗晚晞晟晤晦晧晨普景晰晳晴晶晷智晾暂暃暄暇暑暖暗暢暧暨暮暴暹曉曙曜曝曦曬曰曲曳更書曹曼曾替最會月有朋服朐朔朕朗望朝期朦木未末本札术朱朴朵机朽朿杀杂权杆杈杉李杏材村杖杜杞束杠条来杨杩杭杯杰東杲杳杵杷松板极构枇枉枋析枕林枚果枝枞枢枣枪枫枭枯枰枱枳架枷枸枼柄柏某柑柒染柔柘柚柜柞柠查柩柬柯柱柳柴柿栀栅标栈栉栋栎栏树栓栖栗校栩株样核根格栽栾桀桁桂桃桅框案桉桌桎桐桑桓桔桖桠桡桢档桥桦桧桨桩桶桷桼梁梅梆梏梓梗條梢梦梧梨梭梯械梳梵检棉棋棍棒棕棘棚棛棟棠棣森棰棱棵棺棽椁椅椋植椎椐椒椤椭椰椴椹椽椿楂楊楓楔楗楚楝楞楠楣楦業極楷楸楹楼楽楿概榄榆榈榉榔榕榛榜榞榧榨榫榭榮榴榷榻構槌槎槐様槛槟槲槽槿樂樊樓標樟模樣樨横樱樵樸樹樽樾橄橇橋橘橙機橡橪橱橹橼檀檐檔檗檩檬櫥權欠次欢欣欧欲欺款歆歇歉歌歐歙歡止正此步武歧歪歷歸歹死歼殁殃殆殇殉殊残殒殖殚殡殴段殷殺殼殿毁毂毅毋母每毒毓比毕毗毙毛毡毫毯毽氏氐民氓气氖気氘氙氚氛氟氡氢氣氤氦氧氨氩氪氮氯氰氲水永氽汀汁求汇汉汊汐汕汗汛汝汞江池污汤汨汩汪汰汲汴汶汹決汽汾沁沂沃沅沈沉沌沏沐沓沔沙沛沟没沣沤沥沦沧沪沫沭沮沱河沸油治沼沽沾沿泄泅泉泊泌泓泔法泗泛泞泠泡波泣泥注泩泪泫泮泯泰泱泳泵泷泸泺泻泼泽泾洁洄洋洒洗洙洛洞津洪洮洱洲洳洵洺活洼洽派流浃浅浆浇浈浊测浍济浏浐浑浒浓浔浙浚浜浠浣浥浦浩浪浮浴海浸浼涂涅涇消涉涌涎涓涔涕涛涝涞涟涠涡涣涤润涧涨涩涪涫涮涯液涵涸涿淀淄淅淆淇淋淌淑淖淘淙淚淝淞淡淤淦淨淩淫淬淮深淳混淹添淼清渊渌渍渎渐渑渔渗渚渝渠渡渣渤渥温測渭港渲渴游渺湃湄湍湓湖湘湛湟湫湮湯湾湿溃溅溆溉溏源溜溝溟溢溥溧溪溫溯溱溴溶溺滁滂滇滋滏滑滓滔滕滘滙滚滞滟满滢滤滥滦滨滩滬滴滿漁漂漆漉漏漓演漕漠漢漩漪漫漯漱漳漾潇潋潍潔潘潜潞潢潤潦潭潮潴潸潺潼澄澈澍澎澜澡澤澧澳澶澹激濂濃濉濑濒濕濞濟濠濡濤濮濯濱瀑瀘瀚瀛瀣瀵瀹灌灏灞灡灣火灭灯灰灵灶灸灼灾灿炀炅炉炊炎炒炔炕炖炙炜炝炫炬炭炮炯炳炸点為炼炽烁烂烃烈烊烏烘烙烛烜烟烤烦烧烨烩烫烬热烯烷烹烺烽焉焊焕焖焗焘焙焚無焦焯焰焱然煅煊煌煎煖煙煜煞煤煥煦照煨煮煲煸煽熄熊熏熔熘熙熟熠熥熨熬熱熳熵熹燁燃燈燎燒燕燘燙燚燜營燥燦燧燮燴爆爍爐爨爪爬爭爯爰爱爲爵父爷爸爹爺爻爽爾片版牌牍牒牙牛牟牡牢牦牧物牯牲牵特牺犀犁犇犊犍犟犬犯状犷犸犹狀狂狄狈狍狐狒狗狙狞狠狡狩独狭狮狰狱狸狼猎猕猖猗猛猜猝猥猩猪猫猬献猴猷猾猿獅獐獒獗獠獨獭獲獸獻玄率玉王玑玖玛玟玥玩玫玮环现玲玳玷玺玻珀珂珈珉珊珍珏珐珑珙珞珠珣珥珩班珲珺現球琅理琉琊琏琐琚琛琢琥琦琨琪琬琮琯琰琳琴琵琶琼瑁瑄瑕瑗瑙瑚瑛瑜瑞瑟瑩瑪瑭瑰瑶瑷瑾璀璁璃璇璈璋璎璐璜璞璟璧璨璩環璺瓒瓜瓠瓢瓣瓤瓦瓮瓯瓴瓶瓷瓿甄甘甙甚甜生產産甥用甩甫甬甭甯田由甲申电男甸甹町画甾畅畈界畏畐畔留畜略畦番畫畲畴畵當畸畹畿疃疆疌疏疑疖疗疙疚疝疟疡疣疤疥疫疮疯疱疲疳疵疸疹疼疽疾痂病症痈痉痊痒痔痕痘痛痞痠痢痣痤痧痨痪痫痰痱痴痹痼痿瘀瘁瘊瘘瘙瘟瘠瘢瘤瘦瘩瘪瘫瘴瘸瘾瘿療癌癔癖癜癞癣癫癸登發白百皂的皆皇皈皋皎皑皓皖皙皮皱皲皴皺皿盂盅盆盈益盎盏盐监盒盔盖盗盘盛盜盟盤盥目盯盱盲直相盹盼盾省眈眉看眙眞真眠眦眨眩眭眯眶眷眸眺眼着睁睇睐睑睛睡睢督睦睨睫睬睹睽睾睿瞄瞅瞌瞎瞑瞒瞓瞟瞠瞥瞧瞩瞪瞬瞭瞰瞳瞻瞿矗矛矜矞矢矣知矩矫短矮石矶矸矽矾矿砀码砂砌砍砒研砖砚砜砝砣砥砦砧砬砭砰破砷砸砺砻砼砾础硂硅硒硕硖硚硝硪硫硬确硼碁碇碉碌碍碎碑碓碗碘碚碟碣碧碩碰碱碲碳碴碶確碼碾磁磅磊磋磐磕磚磨磬磴磷磺礁礴示礼社祀祁祈祉祎祐祖祗祙祚祛祜祝神祟祠祢祥票祭祯祷祸祺禀禁禄禅福禦禧禮禹禺离禽禾秀私秃秆秉秋种科秒秕秘租秣秤秦秧秩秭积称秸移秽稀程稍税稔稗稚稞稠稣種稳稷稹稻稼稽稿穂穆穗穩穰穴穵究穷穸穹空穿突窃窄窈窍窑窒窕窖窗窘窜窝窟窠窥窦窨窿立竖站竞竟章竣童竭端競竹竺竽竿笃笆笈笋笏笑笔笕笙笛笠符笨笫第笺笼筆等筋筏筐筑筒答策筛筝筠筱筵筷筹签简箍箐箔箕算管箩箫箬箭箱箴箸節篁篆篇築篑篓篙篝篡篦篪篮篱篷簇簋簌簡簧簪簸簿籁籍籣籤米类籼籽粉粑粒粕粗粘粟粢粤粥粧粪粮粱粲粳粵粹粼粽精粿糁糅糊糍糕糖糗糙糜糝糟糠糯系紀約紅紊紋納純紗級素索紧紫累細終組結絡給絮統絲絶綁綉經綦綫維綱網緑線緣緯緻縣縫縮繁織繡繪繹纂纛纠红纣纤约级纨纪纫纬纭纯纰纱纲纳纵纶纷纸纹纺纽纾线绀绁绂练组绅细织终绉绊绋绌绍绎经绐绑绒结绔绕绗绘给绚绛络绝绞统绠绡绢绣绥绦继绨绩绪绫续绮绯绰绱绲绳维绵绶绷绸绺绻综绽绾绿缀缁缂缃缄缅缆缇缈缉缎缐缓缔缕编缘缙缚缜缝缠缢缤缥缦缨缩缪缫缬缭缮缰缴缸缺罂罄罐网罔罕罗罘罚罡罢罩罪置罱署罹羁羅羊羌美羔羙羚羞羟羡群羧義羯羰羲羸羹羽羿翁翅翊翌翎翏習翔翘翟翠翡翥翦翩翰翱翳翻翼耀老考耄者耆而耍耐耑耒耕耗耘耙耜耦耧耱耳耵耶耷耸耻耽耿聂聆聊聋职联聖聘聚聞聨聪聯聲職聿肃肄肆肇肉肋肌肓肖肘肚肛肝肟肠股肢肤肥肩肪肮肯肱育肴肺肼肽肾肿胀胁胃胄胆背胍胎胖胗胚胛胜胞胡胤胥胧胪胫胬胭胯胰胱胳胴胶胸胺能脂脆脉脊脍脏脐脑脒脓脖脘脚脯脱脲脸脾腆腈腊腋腌腐腑腓腔腕腥腦腩腭腮腰腱腴腸腹腺腻腼腾腿膀膈膊膏膘膚膛膜膝膠膦膨膳膺膻臀臂臃臆臊臣臧臨自臭至致臺臻臼臾舀舅舆與興舊舌舍舒舔舖舛舜舞舟航舫般舰舱舵舶舷舸船艄艇艘艦艮良艰色艳艶艷艹艺艾艿节芃芊芋芍芎芒芗芘芙芜芝芡芥芦芩芪芫芬芭芮芯花芳芷芸芹芽芾苁苄苇苋苍苎苏苑苒苓苔苕苗苘苛苜苝苞苟苡苣若苦苪苫苯英苴苷苹茁茂范茄茅茆茉茌茎茏茗茜茧茨茫茬茭茯茱茴茵茶茸茹茼荀荃荆草荏荐荒荔荘荚荞荟荠荡荣荤荥荧荨荪荫荬荭药荷荸荻荼荽莅莆莉莊莎莒莓莘莜莞莠莨莪莫莱莲莳莴获莹莺莼莽菀菁菅菇菊菌菏菓菖菘菜菟菠菡菩菪華菱菲菽萁萃萄萊萋萌萍萎萘萜萝萤营萦萧萨萬萭萱萸萼落葆葉葑葒著葛葡董葩葫葬葭葱葳葵葺蒂蒄蒋蒌蒙蒜蒟蒡蒤蒲蒸蒻蒽蒿蓄蓉蓋蓑蓓蓖蓝蓟蓥蓦蓬蓮蓼蓿蔑蔓蔗蔚蔟蔡蔫蔬蔷蔸蔺蔻蔼蔽蕃蕈蕉蕊蕒蕙蕤蕨蕲蕴蕹蕾薄薇薈薏薛薡薦薩薪薬薯薰薹藁藉藍藏藐藓藔藕藜藝藤藥藩藻藿蘆蘇蘑蘖蘭蘸蘼虎虏虐虑虔處虚虞號虢虫虬虱虹虻虽虾蚀蚁蚂蚊蚌蚓蚕蚜蚝蚣蚤蚧蚨蚩蚪蚬蚯蚱蚴蚶蛀蛆蛇蛊蛋蛎蛏蛐蛔蛙蛛蛟蛤蛭蛮蛰蛳蛴蛹蛾蜀蜂蜃蜇蜈蜊蜍蜒蜓蜕蜗蜘蜚蜛蜜蜡蜥蜱蜴蜷蜻蜿蝇蝈蝉蝌蝎蝗蝙蝠蝴蝶蝽蝾螂螃螈融螟螨螯螳螺蟀蟆蟋蟑蟒蟠蟹蟾蠄蠓蠔蠕蠖蠡蠢蠹血衅衆行衍術衔街衙衛衡衢衣补表衩衫衬衮衰衲衷衾衿袁袂袄袅袆袈袋袍袒袖袜袤袪被袭袱裁裂装裆裔裕裘裙補裝裟裡裤裨裱裳裴裸裹製褀褂複褐褒褓褔褚褥褪褰褲褶襁襄襟西要覃覆見覌視親覺觀见观规觅视觇览觉觊觎觐觑角觞解触觸言訂計訊訓記訣設許診訾詢試詩話該詹誉誊誌誓誘語誠説課調諾謇講謢謹證識譜警譬護讀變计订讣认讥讨让讪讫训议讯记讲讳讴讶讷许讹论讼讽设访诀证诃评诅识诈诉诊诋词诏译诒试诗诘诙诚诛话诞诟诠诡询诣诤该详诧诩诫诬语误诰诱诲说诵请诸诺读诽课诿谀谁调谄谅谆谈谊谋谌谍谎谏谐谑谒谓谔谕谗谙谚谛谜谟谡谢谣谤谥谦谧谨谩谪谬谭谯谰谱谴谷豁豆豇豉豊豌豐豕豚象豪豫豹豺貂貅貉貊貌貔貝負財貢貨販貭貴買費貼貿賀賓賠賣質賴購贈贏贝贞负贡财责贤败账货质贩贪贫贬购贮贯贰贱贲贴贵贷贸费贺贻贼贾贿赁赂赃资赅赈赉赊赋赌赎赏赐赓赔赖赘赚赛赝赞赠赡赢赣赤赦赫赭走赳赴赵赶起趁超越趋趙趟趣足趴趵趸趾跃跄跆跋跌跎跑跖跚跛距跟跤跨跪路跳践跷跺跻踉踊踌踏踝踞踢踩踪踮踱踵踹蹂蹄蹇蹈蹉蹊蹋蹑蹒蹙蹦蹬蹭蹲蹴蹶蹼蹿躁躇躏身躬躯躲躺車軍軎軒軽載輕輝輪輯輸轉车轧轨轩转轭轮软轰轱轲轴轶轻轼载轿较辄辅辆辈辉辊辋辍辐辑输辕辖辗辘辙辛辜辞辟辣辦辧辨辩辫辰辱農边辽达迁迂迄迅过迈迎运近返还这进远违连迟迢迤迥迦迩迪迫迭迮述迳迷迸迹追退送适逃逄逅逆选逊逍透逐逑递途逗這通逛逝逞速造逢連逭逮逯進逵逸逹逺逻逼逾遁遂遇運遍過遏遐遒道達遗遛遠遢遣遥遨適遭遮遴遵選避邀邂邃還邈邋邏邑邓邕邗邛邝邡邢那邦邨邪邬邮邯邰邱邳邴邵邸邹邺邻郁郅郊郎郏郑郓郗郛郜郝郡郢郦郧部郫郭郯郴郵郸都郾鄂鄄鄉鄙鄞鄢鄣鄭鄯鄱鄺酉酊酋酌配酐酒酗酚酝酞酡酣酥酪酬酮酯酰酱酵酶酷酸酿醇醉醋醌醍醐醒醚醛醜醪醫醬醴醺釀采釉释里重野量金釜針釣鈴鈺鉅鉌鉴銀銘銭銮銷鋪鋼錄錦錯錶鍊鍋鍵鎏鎖鎮鎻鏖鏡鏢鐘鐡鐵鑒鑫鑽钇针钉钊钎钏钒钓钕钗钙钚钛钜钝钞钟钠钡钢钣钥钦钧钨钩钬钮钯钰钱钳钴钵钺钻钼钽钾钿铀铁铂铃铄铅铆铈铉铊铋铌铍铎铐铑铒铕铖铛铜铝铞铟铠铡铢铣铤铧铨铪铬铭铮铰铱铲铵银铸铺链铿销锁锂锄锅锆锈锉锋锌锏锐锑锔锕锗锘错锚锛锝锟锡锢锣锤锥锦锨锭键锯锰锲锴锵锶锷锹锺锻锽镀镁镂镇镉镊镌镍镐镑镒镓镖镗镛镜镝镣镦镧镭镯镰镱镳镶長长門閃開閏閑間閟関閣閥閩關门闪闫闭问闯闰闱闲闳间闵闷闸闹闺闻闽闾闿阀阁阂阄阅阆阈阉阊阎阐阑阔阕阖阗阙阚阜阝队阡阪阮阱防阳阴阵阶阻阿陀陂附际陆陇陈陉陋陌降限陕陛陟陡院除陨险陪陰陲陳陵陶陷陽隅隆隋隍随隐隔隗隘隙際障隧隨隶隹隼隽难雀雁雄雅集雇雉雌雍雎雏雒雕雙雜雞離難雨雪雯雲雳零雷雹電雾需霁霄霆震霉霍霎霏霓霖霜霞霭霰露霸霹霾靈靑青靓靖静靛靜非靠靡面靥革靳靴靶鞅鞋鞍鞑鞘鞠鞣鞭韓韦韧韩韫韬韭音韵韶頂順頓頔頡頤頭頰題顏顔類顧顯页顶顷项顺须顽顾顿颁颂预颅领颇颈颉颊颌颍颐频颓颔颖颗题颚颛颜额颞颠颡颢颤颦颧風飄风飒飓飕飘飙飛飞食飨飬飮飯飲飼飾餅養餐餘餠館餮饃饅饕饥饨饪饬饭饮饯饰饱饲饴饵饶饷饸饹饺饼饽饿馁馄馅馆馈馊馋馍馏馒馕首馗香馥馨馬馮馴駕騰騷驗马驭驮驯驰驱驳驴驶驷驸驹驻驼驽驾驿骁骂骄骅骆骇骊骋验骏骐骑骓骗骚骛骜骝骞骠骡骤骥骧骨骰骶骷骸骺骼髁髂髅髋髌髓體高髙髦髪髮髯髻鬃鬓鬟鬣鬲鬼魁魂魄魅魇魉魏魔魚鮮鯉鯨鯽鱬鱸鱻鱼鱿鲁鲂鲅鲆鲇鲈鲍鲑鲛鲜鲟鲢鲤鲨鲩鲫鲮鲱鲲鲳鲵鲷鲸鲽鳃鳄鳅鳌鳍鳎鳐鳕鳖鳗鳙鳜鳝鳞鳟鳥鳯鳳鴨鴻鴿鵬鶏鷄鷗鷹鸟鸠鸡鸢鸣鸥鸦鸨鸪鸬鸭鸯鸳鸵鸽鸾鸿鹂鹃鹄鹅鹉鹊鹌鹏鹑鹗鹜鹞鹤鹦鹧鹫鹭鹰鹳鹽鹿麂麋麒麓麗麝麟麥麦麯麵麸麺麻麽麾黃黄黍黎黏黑黒黔默黛黜黝點黟黠黯鼎鼓鼙鼠鼬鼻鼽鼾齊齋齐齿龄龈龊龋龌龍龙龚龛龟龢︽︾﹏﹥﹪！＃％＆（）＋，－．／０１２３４５６７８９：；＝？＠ＡＢＣＤＥＦＧＨＩＪＫＬＭＮＯＰＱＲＳＴＵＶＷＸＹＺａｂｃｄｅｆｇｈｉｊｋｌｍｎｏｐｑｒｓｔｕｖｗｘｙｚ｜～￥";
  const DICT_LEN = 6904;

  const HOST_ID = "wb-ocr-host";
  const PAGE_STYLE_ID = "wb-ocr-page-style";
  const KEY_POS = "wbocr.pos";
  const KEY_SHOW_FAB = "wbocr.showFab";
  const KEY_AUTO = "wbocr.auto";
  const KEY_PROFILES = "wbocr.profiles";
  const KEY_ENABLED_SITES = "wbocr.enabledSites";
  const DB_NAME = "wb-ocr-assets";
  const DB_STORE = "assets";
  const AUTO_MIN_SCORE = 0.7;
  const MAX_AUTO_RUNS = 24;
  const LOW_SCORE_RETRY = 0.8;
  const DEFAULT_BEAM_WIDTH = 5;
  const CHARSET_PRESETS = {
    any: null,
    alnum: "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
    alnumLower: "0123456789abcdefghijklmnopqrstuvwxyz",
    digits: "0123456789",
    lower: "abcdefghijklmnopqrstuvwxyz",
    upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
  };
  const FILTER_NAMES = ["default", "contrast", "otsu", "denoise"];
  const FILTER_LABELS = { default: "原图", contrast: "对比度增强", otsu: "二值化", denoise: "中值去噪" };

  const CAPTCHA_ATTR_RE = /(captcha|verify|verif|vcode|imgcode|checkcode|authcode|validcode|seccode|securitycode|randcode|randomcode|kaptcha|yzm|yanzheng|验证码|校验码|图形码|安全码|图形验证)/i;
  const CAPTCHA_LABEL_RE = /(验证码|校验码|图形码|安全码|动态码|确认码|captcha|verification code|security code|verify code|enter code|type the code|看不清|换一张|刷新验证码)/i;
  const CAPTCHA_NEGATIVE_RE = /(avatar|头像|logo|icon|emoji|banner|thumb|product|qrcode|qr-code|wxcode|wechat|alipay|spinner|loading|placeholder|sprite|refresh|reload|close|delete|clear|photo|picture|poster|cover|illustration|hero)/i;
  const CAPTCHA_SRC_RE = /(captcha|vcode|imgcode|checkcode|authcode|validcode|seccode|yzm|verification|verify)/i;
  const CAPTCHA_CODE_INPUT_RE = /(?:^|[\s_=])code(?:[\s_=]|$)/i;
  const REFRESH_HINT_RE = /(换一张|换一换|刷新|看不清|重新获取|refresh|reload|new code|another)/i;
  const CAPTCHA_NEGATIVE_PHRASE_RE = /((?:不含|无需|不需要|不用|没有|免)(?:验证码|校验码|图形码|安全码)|no\s+captcha|without\s+captcha)/gi;

  /* ============================================================
   * 二、纯函数（可被 Node 单测直接 require）
   * ============================================================ */
  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  // 与 PaddleOCR RecResizeImg 对齐：高固定 48，宽按比例缩放，最小 320、最大 3200，
  // 宽度向上取 32 的倍数（右侧零填充在归一化空间里等价于灰底，CTC 会输出 blank）。
  function computeInputShape(srcW, srcH) {
    const w = Math.max(1, Math.round(Number(srcW) || 0));
    const h = Math.max(1, Math.round(Number(srcH) || 0));
    const ratio = w / h;
    const resizedW = clamp(Math.ceil(REC_HEIGHT * ratio), 1, REC_MAX_WIDTH);
    let width = Math.max(REC_MIN_WIDTH, Math.ceil(resizedW / 32) * 32);
    if (width > REC_MAX_WIDTH) width = REC_MAX_WIDTH;
    return { sourceWidth: w, sourceHeight: h, resizedW: resizedW, width: width, height: REC_HEIGHT };
  }

  // Canvas 读出的 RGBA 像素 → 模型输入张量 [3, 48, width]：
  // BGR 通道（DecodeImage img_mode: BGR），(v / 255 - 0.5) / 0.5 = v / 127.5 - 1。
  function buildInputTensorData(rgba, resizedW, width) {
    const plane = REC_HEIGHT * width;
    const out = new Float32Array(3 * plane);
    const rw = Math.min(resizedW, width);
    for (let y = 0; y < REC_HEIGHT; y++) {
      const srcRow = y * rw * 4;
      const dstRow = y * width;
      for (let x = 0; x < rw; x++) {
        const p = srcRow + x * 4;
        out[dstRow + x] = rgba[p + 2] / 127.5 - 1; // B
        out[plane + dstRow + x] = rgba[p + 1] / 127.5 - 1; // G
        out[2 * plane + dstRow + x] = rgba[p] / 127.5 - 1; // R
      }
    }
    return out;
  }

  function normalizeSiteProfile(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    let charset = typeof src.charset === "string" ? src.charset.trim() : "any";
    if (charset !== "any" && !Object.prototype.hasOwnProperty.call(CHARSET_PRESETS, charset)) {
      charset = "any";
    }
    const customCharset =
      typeof src.customCharset === "string"
        ? Array.from(src.customCharset.trim()).slice(0, 128).join("")
        : "";
    let length = Math.floor(Number(src.length) || 0);
    if (!(length > 0)) length = 0;
    if (length > 16) length = 16;
    const preprocess = FILTER_NAMES.indexOf(src.preprocess) !== -1 ? src.preprocess : "default";
    const imageSelector =
      typeof src.imageSelector === "string" ? src.imageSelector.trim().slice(0, 200) : "";
    const inputSelector =
      typeof src.inputSelector === "string" ? src.inputSelector.trim().slice(0, 200) : "";
    const arithmetic = src.arithmetic !== false;
    return {
      charset: charset,
      customCharset: customCharset,
      length: length,
      preprocess: preprocess,
      arithmetic: arithmetic,
      imageSelector: imageSelector,
      inputSelector: inputSelector
    };
  }

  function isDefaultProfile(profile) {
    return (
      profile.charset === "any" &&
      !profile.customCharset &&
      profile.length === 0 &&
      profile.preprocess === "default" &&
      profile.arithmetic === true &&
      !profile.imageSelector &&
      !profile.inputSelector
    );
  }

  function profileDecodeOptions(profile) {
    const p = normalizeSiteProfile(profile);
    const charset = p.customCharset ? p.customCharset : p.charset;
    const constrained = charset !== "any" || p.length > 0;
    return {
      charset: charset,
      length: p.length,
      beamWidth: constrained ? DEFAULT_BEAM_WIDTH : 1
    };
  }

  function resolveDecodeOptions(options) {
    const o = options && typeof options === "object" ? options : {};
    const rawCharset = o.charset === undefined || o.charset === null ? "any" : String(o.charset);
    let literal = null;
    let fold = !!o.lowercase;
    if (rawCharset && rawCharset !== "any") {
      if (Object.prototype.hasOwnProperty.call(CHARSET_PRESETS, rawCharset)) {
        literal = CHARSET_PRESETS[rawCharset];
        if (rawCharset === "alnumLower" || rawCharset === "lower") fold = true;
      } else {
        literal = rawCharset;
      }
    }
    let length = Math.floor(Number(o.length) || 0);
    if (!(length > 0)) length = 0;
    if (length > 16) length = 16;
    let beamWidth = Math.floor(Number(o.beamWidth) || 1);
    if (beamWidth < 1) beamWidth = 1;
    if (beamWidth > 16) beamWidth = 16;
    if (length > 0 && beamWidth < 2) beamWidth = 2;
    return { literal: literal, fold: fold, length: length, beamWidth: beamWidth };
  }

  function buildClassMap(chars, classes, literal, fold) {
    const mappedTo = new Array(classes);
    const allowed = [];
    const byChar = Object.create(null);
    for (let c = 1; c < classes; c++) {
      let ch = "";
      if (c <= chars.length) ch = chars.charAt(c - 1);
      else if (c === chars.length + 1) ch = " ";
      let mapped = "";
      if (ch) {
        if (fold) {
          const lower = ch.toLowerCase();
          if (lower !== ch) mapped = literal === null || literal.indexOf(lower) !== -1 ? lower : "";
          else mapped = literal === null || literal.indexOf(ch) !== -1 ? ch : "";
        } else if (literal !== null) {
          mapped = literal.indexOf(ch) !== -1 ? ch : "";
        } else {
          mapped = ch;
        }
      }
      mappedTo[c] = mapped;
      if (mapped) {
        allowed.push(c);
        if (!byChar[mapped]) byChar[mapped] = [];
        byChar[mapped].push(c);
      }
    }
    return { mappedTo: mappedTo, allowed: allowed, byChar: byChar };
  }

  // PP-OCR 模型输出本身已是每帧概率（行和≈1）；若传入未归一化 logits 则逐帧 softmax
  function buildProbRows(logits, timeSteps, classes) {
    const rows = new Float32Array(timeSteps * classes);
    for (let t = 0; t < timeSteps; t++) {
      const base = t * classes;
      let sum = 0;
      let min = Infinity;
      for (let c = 0; c < classes; c++) {
        const v = logits[base + c];
        sum += v;
        if (v < min) min = v;
      }
      if (sum >= 0.9 && sum <= 1.1 && min >= -1e-3) {
        for (let c = 0; c < classes; c++) rows[base + c] = Math.max(0, logits[base + c]);
      } else {
        let max = -Infinity;
        for (let c = 0; c < classes; c++) {
          const v = logits[base + c];
          if (v > max) max = v;
        }
        let denom = 0;
        for (let c = 0; c < classes; c++) denom += Math.exp(logits[base + c] - max);
        for (let c = 0; c < classes; c++) rows[base + c] = Math.exp(logits[base + c] - max) / denom;
      }
    }
    return rows;
  }

  function decodeGreedyConstrained(rows, timeSteps, classes, map) {
    const allowed = map.allowed;
    const mapped = map.mappedTo;
    let text = "";
    let scoreSum = 0;
    let tokens = 0;
    let prev = 0;
    for (let t = 0; t < timeSteps; t++) {
      const base = t * classes;
      let best = 0;
      let bestVal = rows[base];
      for (let i = 0; i < allowed.length; i++) {
        const c = allowed[i];
        const v = rows[base + c];
        if (v > bestVal) {
          bestVal = v;
          best = c;
        }
      }
      if (best !== 0 && best !== prev) {
        const ch = mapped[best];
        if (ch) {
          text += ch;
          scoreSum += bestVal;
          tokens++;
        }
      }
      prev = best;
    }
    return { text: text, score: tokens ? scoreSum / tokens : 0, tokens: tokens };
  }

  function logAddExp(a, b) {
    if (a === -Infinity) return b;
    if (b === -Infinity) return a;
    if (a < b) {
      const tmp = a;
      a = b;
      b = tmp;
    }
    return a + Math.log(1 + Math.exp(b - a));
  }

  // CTC 前缀 beam search（带字符集约束与可选长度约束）
  function ctcPrefixBeamSearch(rows, timeSteps, classes, map, beamWidth, expectedLength) {
    const EPS = 1e-12;
    const allowed = map.allowed;
    const mapped = map.mappedTo;
    const PRUNE_TOPK = 32;
    const pruneChars = allowed.length > 64;
    let beams = [{ text: "", pB: 0, pNB: -Infinity }];
    for (let t = 0; t < timeSteps; t++) {
      const base = t * classes;
      let candClasses;
      if (pruneChars) {
        const top = [];
        for (let i = 0; i < allowed.length; i++) {
          const c = allowed[i];
          const p = rows[base + c];
          if (top.length < PRUNE_TOPK) {
            top.push({ c: c, p: p });
            top.sort(function (a, b) {
              return a.p - b.p;
            });
          } else if (p > top[0].p) {
            top[0].c = c;
            top[0].p = p;
            top.sort(function (a, b) {
              return a.p - b.p;
            });
          }
        }
        candClasses = top.map(function (x) {
          return x.c;
        });
      } else {
        candClasses = allowed;
      }
      const cand = [];
      for (let i = 0; i < candClasses.length; i++) {
        const c = candClasses[i];
        const p = rows[base + c];
        if (p <= 0) continue;
        cand.push({ ch: mapped[c], logp: Math.log(p < EPS ? EPS : p) });
      }
      const lb = Math.log(rows[base] < EPS ? EPS : rows[base]);
      const nextMap = new Map();
      const touch = function (text) {
        let b = nextMap.get(text);
        if (!b) {
          b = { text: text, pB: -Infinity, pNB: -Infinity };
          nextMap.set(text, b);
        }
        return b;
      };
      for (let bi = 0; bi < beams.length; bi++) {
        const beam = beams[bi];
        const total = logAddExp(beam.pB, beam.pNB);
        if (total === -Infinity) continue;
        const sameBlank = touch(beam.text);
        sameBlank.pB = logAddExp(sameBlank.pB, total + lb);
        const last = beam.text ? beam.text.charAt(beam.text.length - 1) : "";
        for (let ci = 0; ci < cand.length; ci++) {
          const item = cand[ci];
          if (beam.text && item.ch === last) {
            if (beam.pNB > -Infinity) {
              const same = touch(beam.text);
              same.pNB = logAddExp(same.pNB, beam.pNB + item.logp);
            }
            if (beam.pB > -Infinity && (!expectedLength || beam.text.length < expectedLength)) {
              const nt = beam.text + item.ch;
              const nb = touch(nt);
              nb.pNB = logAddExp(nb.pNB, beam.pB + item.logp);
            }
          } else {
            if (expectedLength && beam.text.length >= expectedLength) continue;
            const nt = beam.text + item.ch;
            const nb = touch(nt);
            nb.pNB = logAddExp(nb.pNB, total + item.logp);
          }
        }
      }
      beams = Array.from(nextMap.values());
      beams.sort(function (a, b) {
        return logAddExp(b.pB, b.pNB) - logAddExp(a.pB, a.pNB);
      });
      if (beams.length > beamWidth) beams.length = beamWidth;
    }
    if (!beams.length) return "";
    if (expectedLength > 0) {
      for (let i = 0; i < beams.length; i++) {
        if (beams[i].text.length === expectedLength) return beams[i].text;
      }
    }
    return beams[0].text;
  }

  // 对 beam search 选出的文本做一次 CTC 强制对齐，取每个字符对应帧概率的均值作为置信度
  function scoreCtcText(rows, timeSteps, classes, map, text) {
    const chars = Array.from(text || "");
    const n = chars.length;
    if (!n) return { score: 0, tokens: 0 };
    const S = 2 * n + 1;
    const NEG = -1e100;
    const charProb = function (t, ch) {
      const base = t * classes;
      const ids = map.byChar[ch];
      if (!ids) return 0;
      let p = 0;
      for (let i = 0; i < ids.length; i++) p += rows[base + ids[i]];
      return p;
    };
    const logp = function (p) {
      return Math.log(p > 1e-12 ? p : 1e-12);
    };
    const trace = [];
    let prev = new Array(S).fill(NEG);
    prev[0] = logp(rows[0]);
    prev[1] = logp(charProb(0, chars[0]));
    trace.push(prev.slice());
    for (let t = 1; t < timeSteps; t++) {
      const cur = new Array(S).fill(NEG);
      for (let k = 0; k < S; k++) {
        const isBlank = k % 2 === 0;
        const p = isBlank ? rows[t * classes] : charProb(t, chars[(k - 1) / 2]);
        if (p <= 0) continue;
        let bestPrev = prev[k];
        if (k > 0 && prev[k - 1] > bestPrev) bestPrev = prev[k - 1];
        if (k > 1 && !isBlank) {
          const ch = chars[(k - 1) / 2];
          const ch2 = chars[(k - 3) / 2];
          if (ch !== ch2 && prev[k - 2] > bestPrev) bestPrev = prev[k - 2];
        }
        if (bestPrev > NEG / 2) cur[k] = bestPrev + logp(p);
      }
      trace.push(cur.slice());
      prev = cur;
    }
    let k = S - 1;
    if (S >= 2 && prev[S - 2] > prev[S - 1]) k = S - 2;
    if (prev[k] <= NEG / 2) return { score: 0, tokens: n };
    const bestCharProb = new Array(n).fill(0);
    for (let t = timeSteps - 1; t >= 0; t--) {
      if (k % 2 === 1) {
        const idx = (k - 1) / 2;
        const p = charProb(t, chars[idx]);
        if (p > bestCharProb[idx]) bestCharProb[idx] = p;
      }
      if (t === 0) break;
      const prevDp = trace[t - 1];
      let bestPrev = prevDp[k];
      let prevK = k;
      if (k > 0 && prevDp[k - 1] > bestPrev) {
        bestPrev = prevDp[k - 1];
        prevK = k - 1;
      }
      if (k > 1 && k % 2 === 1) {
        const ch = chars[(k - 1) / 2];
        const ch2 = chars[(k - 3) / 2];
        if (ch !== ch2 && prevDp[k - 2] > bestPrev) {
          bestPrev = prevDp[k - 2];
          prevK = k - 2;
        }
      }
      k = prevK;
    }
    let sum = 0;
    for (let i = 0; i < n; i++) sum += bestCharProb[i];
    return { score: sum / n, tokens: n };
  }

  // CTC 解码：不传 options 时保持 PaddleOCR CTCLabelDecode 默认贪心行为；
  // options 支持 { charset: 预设名或字面字符集, lowercase, length, beamWidth }。
  function decodeCtc(logits, dims, dict, options) {
    const chars = dict === undefined ? DICT : dict;
    const timeSteps = dims && dims.length >= 3 ? dims[1] : 0;
    const classes = dims && dims.length >= 3 ? dims[2] : 0;
    if (!logits || !timeSteps || !classes || logits.length < timeSteps * classes) {
      return { text: "", score: 0, tokens: 0 };
    }
    const opts = options && typeof options === "object" ? resolveDecodeOptions(options) : null;
    if (!opts || (!opts.literal && !opts.fold && opts.length <= 0 && opts.beamWidth <= 1)) {
      let text = "";
      let scoreSum = 0;
      let tokens = 0;
      let prev = 0;
      for (let t = 0; t < timeSteps; t++) {
        const base = t * classes;
        let best = 0;
        let bestVal = logits[base];
        for (let c = 1; c < classes; c++) {
          const v = logits[base + c];
          if (v > bestVal) {
            bestVal = v;
            best = c;
          }
        }
        if (best !== 0 && best !== prev) {
          let ch = "";
          if (best <= chars.length) ch = chars.charAt(best - 1);
          else if (best === chars.length + 1) ch = " ";
          if (ch) {
            text += ch;
            scoreSum += bestVal;
            tokens++;
          }
        }
        prev = best;
      }
      return { text: text, score: tokens ? scoreSum / tokens : 0, tokens: tokens };
    }
    const map = buildClassMap(chars, classes, opts.literal, opts.fold);
    const rows = buildProbRows(logits, timeSteps, classes);
    if (opts.length > 0 || opts.beamWidth > 1) {
      const width = opts.beamWidth > 1 ? opts.beamWidth : DEFAULT_BEAM_WIDTH;
      const text = ctcPrefixBeamSearch(rows, timeSteps, classes, map, width, opts.length);
      const scored = scoreCtcText(rows, timeSteps, classes, map, text);
      return { text: text, score: scored.score, tokens: scored.tokens };
    }
    return decodeGreedyConstrained(rows, timeSteps, classes, map);
  }

  // 算术验证码后处理：识别出 "3+5=?" / "6×7＝？" 等算式时本地求值
  function evaluateArithmetic(text) {
    const raw = String(text === undefined || text === null ? "" : text).trim();
    if (!raw) return null;
    const s = raw
      .replace(/[０-９]/g, function (ch) {
        return String.fromCharCode(ch.charCodeAt(0) - 0xfee0);
      })
      .replace(/[＋]/g, "+")
      .replace(/[－−—–]/g, "-")
      .replace(/[＝]/g, "=")
      .replace(/[？]/g, "?")
      .replace(/[×✕xX·]/g, "*")
      .replace(/[÷]/g, "/")
      .replace(/\s+/g, "");
    const m = /^([0-9]+(?:\.[0-9]+)?(?:[+\-*/][0-9]+(?:\.[0-9]+)?)+)=?\?$/.exec(s);
    if (!m) return null;
    const expr = m[1];
    const parts = expr.split(/([+\-*/])/);
    if (parts.length % 2 !== 1) return null;
    const nums = [];
    const ops = [];
    for (let i = 0; i < parts.length; i += 2) {
      const n = Number(parts[i]);
      if (!isFinite(n)) return null;
      nums.push(n);
      if (i > 0) ops.push(parts[i - 1]);
    }
    if (!ops.length) return null;
    const stackNum = [nums[0]];
    const stackOp = [];
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i];
      const r = nums[i + 1];
      if (op === "*" || op === "/") {
        if (op === "/" && r === 0) return null;
        const l = stackNum.pop();
        stackNum.push(op === "*" ? l * r : l / r);
      } else {
        stackOp.push(op);
        stackNum.push(r);
      }
    }
    let result = stackNum[0];
    for (let i = 0; i < stackOp.length; i++) {
      const r = stackNum[i + 1];
      result = stackOp[i] === "+" ? result + r : result - r;
    }
    if (!isFinite(result)) return null;
    const out =
      Math.abs(result - Math.round(result)) < 1e-9
        ? String(Math.round(result))
        : String(Math.round(result * 1e6) / 1e6);
    return { expression: raw, result: out, value: result };
  }

  // 预处理方案：default（原图）/ contrast（灰度对比度拉伸）/ otsu（灰度二值化）/ denoise（灰度中值去噪）
  function applyFilterToRgba(rgba, width, height, filter) {
    if (!rgba || !width || !height) return rgba;
    const name = filter || "default";
    if (name === "default") return rgba;
    const n = width * height;
    const gray = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = i * 4;
      gray[i] = rgba[p] * 0.299 + rgba[p + 1] * 0.587 + rgba[p + 2] * 0.114;
    }
    const out = new Uint8ClampedArray(rgba.length);
    if (name === "contrast") {
      let min = 255;
      let max = 0;
      for (let i = 0; i < n; i++) {
        if (gray[i] < min) min = gray[i];
        if (gray[i] > max) max = gray[i];
      }
      const span = max - min;
      for (let i = 0; i < n; i++) {
        const v = span >= 8 ? ((gray[i] - min) * 255) / span : gray[i];
        const p = i * 4;
        out[p] = out[p + 1] = out[p + 2] = v;
        out[p + 3] = rgba[p + 3];
      }
      return out;
    }
    let processed = gray;
    if (name === "denoise") {
      processed = new Float32Array(n);
      const win = new Float32Array(9);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const idx = y * width + x;
          if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
            processed[idx] = gray[idx];
            continue;
          }
          let k = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) win[k++] = gray[(y + dy) * width + (x + dx)];
          }
          for (let a = 0; a < 9; a++) {
            for (let b = a + 1; b < 9; b++) {
              if (win[b] < win[a]) {
                const tmp = win[a];
                win[a] = win[b];
                win[b] = tmp;
              }
            }
          }
          processed[idx] = win[4];
        }
      }
      for (let i = 0; i < n; i++) {
        const p = i * 4;
        const v = processed[i];
        out[p] = out[p + 1] = out[p + 2] = v;
        out[p + 3] = rgba[p + 3];
      }
      return out;
    }
    const hist = new Float64Array(256);
    for (let i = 0; i < n; i++) {
      hist[Math.max(0, Math.min(255, Math.round(processed[i])))]++;
    }
    const total = n;
    let sumAll = 0;
    for (let i = 0; i < 256; i++) sumAll += i * hist[i];
    let sumB = 0;
    let wB = 0;
    let maxVar = -1;
    let threshold = 127;
    for (let i = 0; i < 256; i++) {
      wB += hist[i];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sumB += i * hist[i];
      const mB = sumB / wB;
      const mF = (sumAll - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > maxVar) {
        maxVar = between;
        threshold = i;
      }
    }
    let dark = 0;
    for (let i = 0; i < n; i++) if (processed[i] <= threshold) dark++;
    const invert = dark > n * 0.6;
    for (let i = 0; i < n; i++) {
      const isDark = processed[i] <= threshold;
      const v = invert ? (isDark ? 255 : 0) : isDark ? 0 : 255;
      const p = i * 4;
      out[p] = out[p + 1] = out[p + 2] = v;
      out[p + 3] = rgba[p + 3];
    }
    return out;
  }

  // 从 getComputedStyle().backgroundImage 里取出第一个 url(...)，支持单引号 / 双引号 / 无引号。
  function parseBackgroundImageUrl(value) {
    if (!value || value === "none") return "";
    const m = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"]*))\s*\)/i.exec(String(value));
    if (!m) return "";
    return (m[1] || m[2] || m[3] || "").trim();
  }

  // 自动检测的尺寸门限：单行图形验证码通常为宽 44~520、高 16~180、宽高比 1.1~10 的矩形；
  // 头像、图标、横幅、整页图片会被排除。
  function captchaSizeLooksValid(w, h) {
    const width = Number(w) || 0;
    const height = Number(h) || 0;
    if (!(width > 0 && height > 0)) return false;
    if (width < 44 || width > 520 || height < 16 || height > 180) return false;
    const ratio = width / height;
    return ratio >= 1.1 && ratio <= 10;
  }

  // 自动检测评分：综合元素属性 / 图片地址 / 邻近文字 / 邻近输入框特征 / 尺寸比例。
  // 返回 { score, auto, reason }；只有命中强信号且总分 >= 5 才允许自动 OCR 并填充。
  function scoreCaptchaCandidate(info) {
    const d = info || {};
    const width = Number(d.width) || 0;
    const height = Number(d.height) || 0;
    if (!captchaSizeLooksValid(width, height)) return { score: -1, auto: false, reason: "size" };
    const attrText = String(d.attrText || "");
    const ancestorAttrText = String(d.ancestorAttrText || "");
    const src = String(d.src || "");
    const labelText = String(d.labelText || "").replace(CAPTCHA_NEGATIVE_PHRASE_RE, " ");
    const inputText = String(d.inputText || "");
    const tag = String(d.tag || "");
    const strongAttr = CAPTCHA_ATTR_RE.test(attrText);
    const ancestorStrong = CAPTCHA_ATTR_RE.test(ancestorAttrText);
    const strongSrc = tag === "IMG" && CAPTCHA_SRC_RE.test(src);
    const negative = CAPTCHA_NEGATIVE_RE.test(attrText + " " + src) || /\.(svg|ico)(?:[?#]|$)/i.test(src);
    if (negative && !strongAttr) return { score: 0, auto: false, reason: "negative" };
    const labelMatch = CAPTCHA_LABEL_RE.test(labelText);
    const labelClose = d.labelClose === true || (d.labelClose === undefined && labelMatch);
    const inputMatch = CAPTCHA_ATTR_RE.test(inputText) || CAPTCHA_CODE_INPUT_RE.test(inputText);
    const inputClose = d.inputClose === true || (d.inputClose === undefined && inputMatch);
    const typical = width >= 60 && width <= 360 && height >= 18 && height <= 110 && width / height >= 1.4 && width / height <= 8;
    let score = 0;
    if (strongAttr) score += 5;
    else if (ancestorStrong) score += 3;
    if (strongSrc) score += 3;
    if (labelClose && labelMatch) score += 4;
    else if (labelMatch) score += 1;
    if (inputClose && inputMatch) score += 3;
    else if (inputMatch) score += 1;
    if (d.refreshHint) score += 1;
    score += typical ? 2 : 1;
    if (tag === "CANVAS") score += 1;
    const strong = strongAttr || ancestorStrong || strongSrc || (labelClose && labelMatch) || (inputClose && inputMatch);
    const auto = strong && score >= 5;
    return { score: score, auto: auto, reason: auto ? "captcha" : "weak" };
  }

  /* ============================================================
   * 三、轻量存储、GM 请求与本地缓存
   * ============================================================ */
  const store = {
    get: function (key, fallback) {
      try {
        if (typeof GM_getValue === "function") {
          const v = GM_getValue(key, fallback);
          return v === undefined ? fallback : v;
        }
        const raw = window.localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) {
        return fallback;
      }
    },
    set: function (key, value) {
      try {
        if (typeof GM_setValue === "function") GM_setValue(key, value);
        else window.localStorage.setItem(key, JSON.stringify(value));
      } catch (e) {
        /* 忽略存储失败 */
      }
    }
  };

  let siteProfiles = null;
  let siteProfile = null;
  let siteProfileLoaded = false;

  function normalizeSiteRule(value) {
    let rule = String(value == null ? "" : value).trim().toLowerCase();
    if (!rule) return "";
    if (rule === "*" || rule === "file://") return rule;
    if (rule.slice(0, 2) === "*.") rule = rule.slice(2);
    return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(rule) ? rule : "";
  }

  function normalizeEnabledSites(value) {
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch (e) {
        return [];
      }
    }
    if (!Array.isArray(value)) return [];
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const rule = normalizeSiteRule(value[i]);
      if (rule && out.indexOf(rule) === -1) out.push(rule);
    }
    return out;
  }

  function currentHostKey() {
    try {
      return String(location.hostname || "").toLowerCase();
    } catch (e) {
      return "";
    }
  }

  function currentSiteKey() {
    return currentHostKey() || "*";
  }

  function siteRuleMatches(site, rule) {
    const host = String(site || "").toLowerCase();
    const normalized = normalizeSiteRule(rule);
    if (!host || !normalized) return false;
    if (normalized === "*") return true;
    if (normalized === "file://") return host === "file://";
    if (host === normalized) return true;
    const suffix = "." + normalized;
    return host.length > suffix.length && host.slice(-suffix.length) === suffix;
  }

  function loadEnabledSites() {
    return normalizeEnabledSites(store.get(KEY_ENABLED_SITES, []));
  }

  function isSiteEnabled() {
    const site = currentHostKey();
    if (!site) return false;
    const rules = loadEnabledSites();
    for (let i = 0; i < rules.length; i++) {
      if (siteRuleMatches(site, rules[i])) return true;
    }
    return false;
  }

  function setCurrentSiteEnabled(enable) {
    const site = currentHostKey();
    if (!site) return false;
    let rules = loadEnabledSites();
    if (enable) {
      if (!rules.some(function (rule) { return siteRuleMatches(site, rule); })) rules.push(site);
    } else {
      rules = rules.filter(function (rule) { return !siteRuleMatches(site, rule); });
    }
    store.set(KEY_ENABLED_SITES, rules);
    return !!enable;
  }

  function loadSiteProfiles() {
    const raw = store.get(KEY_PROFILES, {});
    siteProfiles = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    siteProfile = normalizeSiteProfile(siteProfiles[currentSiteKey()]);
    siteProfileLoaded = true;
    return siteProfile;
  }

  function getSiteProfile() {
    if (!siteProfileLoaded) loadSiteProfiles();
    return siteProfile;
  }

  function saveSiteProfile(raw) {
    if (!siteProfileLoaded) loadSiteProfiles();
    const key = currentSiteKey();
    const p = normalizeSiteProfile(raw);
    if (isDefaultProfile(p)) delete siteProfiles[key];
    else siteProfiles[key] = p;
    store.set(KEY_PROFILES, siteProfiles);
    siteProfile = p;
    return p;
  }

  function clearSiteProfile() {
    if (!siteProfileLoaded) loadSiteProfiles();
    delete siteProfiles[currentSiteKey()];
    store.set(KEY_PROFILES, siteProfiles);
    siteProfile = normalizeSiteProfile(null);
    return siteProfile;
  }

  function arrayBufferOf(value) {
    if (!value) return null;
    if (Object.prototype.toString.call(value) === "[object ArrayBuffer]") return value;
    if (value.buffer && Object.prototype.toString.call(value.buffer) === "[object ArrayBuffer]") {
      return value.buffer.slice(value.byteOffset || 0, (value.byteOffset || 0) + value.byteLength);
    }
    return null;
  }

  function fetchBinaryGM(url, onProgress) {
    return new Promise(function (resolve, reject) {
      if (typeof GM_xmlhttpRequest !== "function") {
        reject(new Error("当前脚本管理器不支持 GM_xmlhttpRequest"));
        return;
      }
      let settled = false;
      function finish(fn, value) {
        if (settled) return;
        settled = true;
        fn(value);
      }
      try {
        GM_xmlhttpRequest({
          method: "GET",
          url: url,
          responseType: "arraybuffer",
          timeout: 180000,
          onprogress: function (ev) {
            if (onProgress) {
              try {
                onProgress(ev || {});
              } catch (e) {
                /* 忽略进度回调异常 */
              }
            }
          },
          onload: function (res) {
            if (res && res.status >= 200 && res.status < 300 && res.response) {
              finish(resolve, res.response);
            } else {
              finish(reject, new Error("HTTP " + ((res && res.status) || "?") + "：" + url));
            }
          },
          onerror: function () {
            finish(reject, new Error("网络请求失败：" + url));
          },
          ontimeout: function () {
            finish(reject, new Error("请求超时：" + url));
          },
          onabort: function () {
            finish(reject, new Error("请求已取消"));
          }
        });
      } catch (e) {
        finish(reject, e);
      }
    });
  }

  function openAssetDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("indexedDB 不可用"));
        return;
      }
      let req;
      try {
        req = indexedDB.open(DB_NAME, 1);
      } catch (e) {
        reject(e);
        return;
      }
      req.onupgradeneeded = function () {
        try {
          if (!req.result.objectStoreNames.contains(DB_STORE)) req.result.createObjectStore(DB_STORE);
        } catch (e) {
          /* 忽略建表异常 */
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error || new Error("indexedDB 打开失败"));
      };
      req.onblocked = function () {
        reject(new Error("indexedDB 被阻塞"));
      };
    });
  }

  async function idbGetAsset(key) {
    try {
      const db = await openAssetDb();
      return await new Promise(function (resolve) {
        let result = null;
        try {
          const tx = db.transaction(DB_STORE, "readonly");
          const rq = tx.objectStore(DB_STORE).get(key);
          rq.onsuccess = function () {
            result = rq.result || null;
          };
          tx.oncomplete = function () {
            try {
              db.close();
            } catch (e) {
              /* 忽略 */
            }
            resolve(arrayBufferOf(result));
          };
          tx.onerror = function () {
            try {
              db.close();
            } catch (e) {
              /* 忽略 */
            }
            resolve(null);
          };
        } catch (e) {
          resolve(null);
        }
      });
    } catch (e) {
      return null;
    }
  }

  async function idbPutAsset(key, buffer) {
    try {
      const db = await openAssetDb();
      await new Promise(function (resolve) {
        try {
          const tx = db.transaction(DB_STORE, "readwrite");
          tx.objectStore(DB_STORE).put(buffer, key);
          tx.oncomplete = function () {
            try {
              db.close();
            } catch (e) {
              /* 忽略 */
            }
            resolve();
          };
          tx.onerror = function () {
            try {
              db.close();
            } catch (e) {
              /* 忽略 */
            }
            resolve();
          };
          tx.onabort = tx.onerror;
        } catch (e) {
          resolve();
        }
      });
    } catch (e) {
      /* 配额不足或隐私模式下跳过缓存 */
    }
  }

  let memoryAssets = Object.create(null);
  let ocrSession = null;
  let sessionPromise = null;

  function getOrt() {
    try {
      if (typeof ort !== "undefined" && ort && typeof ort.InferenceSession === "function") {
        return ort;
      }
    } catch (e) {
      /* 忽略 */
    }
    try {
      if (typeof window !== "undefined" && window.ort && typeof window.ort.InferenceSession === "function") {
        return window.ort;
      }
    } catch (e) {
      /* 忽略 */
    }
    return null;
  }

  // 与 ORT 1.18 内部检测 SIMD 的字节序列一致
  function wasmSimdSupported() {
    try {
      return WebAssembly.validate(
        new Uint8Array([
          0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 30, 1, 28, 0, 65, 0,
          253, 15, 253, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 253, 186, 1, 26, 11
        ])
      );
    } catch (e) {
      return false;
    }
  }

  function formatMb(bytes) {
    return (bytes / 1048576).toFixed(1) + " MB";
  }

  async function loadAsset(key, urls, label, onStatus) {
    if (memoryAssets[key]) return memoryAssets[key];
    const cached = await idbGetAsset(key);
    if (cached && cached.byteLength > 1024) {
      memoryAssets[key] = cached;
      return cached;
    }
    let lastErr = null;
    for (let i = 0; i < urls.length; i++) {
      try {
        const raw = await fetchBinaryGM(urls[i], function (ev) {
          if (!onStatus) return;
          if (ev.total > 0) {
            onStatus({ text: "下载" + label + " " + formatMb(ev.loaded) + " / " + formatMb(ev.total), percent: Math.round((ev.loaded / ev.total) * 100) });
          } else {
            onStatus({ text: "下载" + label + " " + formatMb(ev.loaded || 0), percent: null });
          }
        });
        const buf = arrayBufferOf(raw);
        if (!buf || buf.byteLength < 65536) throw new Error("返回内容无效");
        memoryAssets[key] = buf;
        idbPutAsset(key, buf);
        return buf;
      } catch (e) {
        lastErr = e;
      }
    }
    throw new Error("下载" + label + "失败（" + ((lastErr && lastErr.message) || "网络异常") + "）");
  }

  function isWasmBinary(buf) {
    if (!buf || buf.byteLength < 8) return false;
    const head = new Uint8Array(buf, 0, 4);
    return head[0] === 0x00 && head[1] === 0x61 && head[2] === 0x73 && head[3] === 0x6d;
  }

  async function ensureSession(onStatus) {
    if (ocrSession) return ocrSession;
    if (sessionPromise) return sessionPromise;
    sessionPromise = (async function () {
      const O = getOrt();
      if (!O) {
        throw new Error(
          "ONNX 运行时未加载：请确认 Tampermonkey 已允许安装时加载 @require（onnxruntime-web），然后刷新页面重试"
        );
      }
      const simd = wasmSimdSupported();
      const wasmName = simd ? "ort-wasm-simd.wasm" : "ort-wasm.wasm";
      if (onStatus) {
        onStatus({ text: "加载推理运行时与识别模型（首次约 15 MB，之后走本地缓存）", percent: null });
      }
      const downloads = await Promise.all([
        loadAsset("ort:" + ORT_VERSION + ":" + wasmName, [ORT_DIST + wasmName], "推理运行时", onStatus),
        loadAsset(MODEL_CACHE_KEY, MODEL_URLS, "识别模型", onStatus)
      ]);
      const wasmBuf = downloads[0];
      const modelBuf = downloads[1];
      if (!isWasmBinary(wasmBuf)) throw new Error("推理运行时文件不是合法的 WebAssembly");
      if (modelBuf.byteLength < 1000000) throw new Error("OCR 模型文件大小异常");

      O.env.wasm.numThreads = 1;
      O.env.wasm.simd = simd;
      O.env.wasm.proxy = false;
      const wasmPaths = {};
      const sentinel = "https://wb-ocr.invalid/" + wasmName;
      wasmPaths[wasmName] = sentinel;
      let patched = false;
      let blobUrl = "";
      const holders = [];
      const addFetchHolder = function (obj) {
        if (!obj || typeof obj.fetch !== "function") return;
        for (let i = 0; i < holders.length; i++) {
          if (holders[i].obj === obj) return;
        }
        const orig = obj.fetch;
        const wrapper = function (input, init) {
          const url = typeof input === "string" ? input : (input && input.url) || "";
          if (url === sentinel) {
            return Promise.resolve(
              new Response(wasmBuf, { status: 200, headers: { "Content-Type": "application/wasm" } })
            );
          }
          return orig.apply(this, arguments);
        };
        try {
          obj.fetch = wrapper;
          holders.push({ obj: obj, orig: orig });
        } catch (e) {
          /* 当前作用域不可写时跳过 */
        }
      };
      try {
        // ORT 1.18 的 wasm 加载会走 fetch；临时拦截哨兵 URL 直接返回已通过 GM 下载的字节，
        // 既跳过页面 CSP connect-src 限制，也避免二次网络请求。拦截失败时退回 blob URL。
        addFetchHolder(typeof window !== "undefined" ? window : null);
        try {
          if (typeof globalThis !== "undefined") addFetchHolder(globalThis);
        } catch (e) {
          /* 忽略 */
        }
        patched = holders.length > 0;
        if (!patched) {
          blobUrl = URL.createObjectURL(new Blob([wasmBuf], { type: "application/wasm" }));
          wasmPaths[wasmName] = blobUrl;
        }
        O.env.wasm.wasmPaths = wasmPaths;
        if (onStatus) onStatus({ text: "初始化推理引擎…", percent: null });
        const session = await O.InferenceSession.create(modelBuf, { executionProviders: ["wasm"] });
        ocrSession = session;
        return session;
      } finally {
        for (let i = 0; i < holders.length; i++) {
          try {
            holders[i].obj.fetch = holders[i].orig;
          } catch (e) {
            /* 忽略还原失败 */
          }
        }
        if (blobUrl) {
          try {
            URL.revokeObjectURL(blobUrl);
          } catch (e) {
            /* 忽略 */
          }
        }
        try {
          O.env.wasm.wasmPaths = undefined;
        } catch (e) {
          /* 忽略 */
        }
      }
    })();
    try {
      return await sessionPromise;
    } catch (e) {
      sessionPromise = null;
      throw e;
    }
  }

  function clearAssetCache() {
    const oldSession = ocrSession;
    memoryAssets = Object.create(null);
    ocrSession = null;
    sessionPromise = null;
    if (oldSession && typeof oldSession.release === "function") {
      try {
        Promise.resolve(oldSession.release()).catch(function () {});
      } catch (e) {
        /* 忽略 */
      }
    }
    try {
      indexedDB.deleteDatabase(DB_NAME);
    } catch (e) {
      /* 忽略 */
    }
  }

  /* ============================================================
   * 四、页面元素捕捉与图像预处理
   * ============================================================ */
  function isElement(node) {
    return !!node && node.nodeType === 1;
  }

  function createCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function candidateOf(el) {
    if (!isElement(el) || el.id === HOST_ID) return null;
    const tag = el.tagName;
    if (tag === "IMG") return { el: el, kind: "img" };
    if (tag === "CANVAS") return { el: el, kind: "canvas" };
    let bg = "";
    try {
      bg = parseBackgroundImageUrl(window.getComputedStyle(el).backgroundImage);
    } catch (e) {
      bg = "";
    }
    if (bg) return { el: el, kind: "bg", url: bg };
    return null;
  }

  function isCandidateVisible(c, rect) {
    try {
      const r = rect || c.el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return false;
      if (r.bottom <= 0 || r.right <= 0) return false;
      if (r.top >= window.innerHeight || r.left >= window.innerWidth) return false;
      const cs = window.getComputedStyle(c.el);
      if (cs && (cs.visibility === "hidden" || cs.display === "none")) return false;
      return true;
    } catch (e) {
      return false;
    }
  }

  function findCandidateAt(x, y) {
    let list;
    try {
      list = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [document.elementFromPoint(x, y)];
    } catch (e) {
      list = [];
    }
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      if (!el || el.id === HOST_ID) continue;
      const c = candidateOf(el);
      if (c && isCandidateVisible(c)) return c;
    }
    return null;
  }

  function loadImageElement(url) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.decoding = "async";
      img.onload = function () {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve(img);
        else reject(new Error("图片尺寸为空"));
      };
      img.onerror = function () {
        reject(new Error("图片解码失败"));
      };
      img.src = url;
    });
  }

  function dataUrlToBlob(dataUrl) {
    const comma = dataUrl.indexOf(",");
    if (comma < 0) throw new Error("无效的 data URL");
    const head = dataUrl.slice(0, comma);
    const body = dataUrl.slice(comma + 1);
    const isBase64 = /;base64/i.test(head);
    const mime = (/^data:([^;,]+)/i.exec(head) || [])[1] || "image/png";
    let bytes;
    if (isBase64) {
      const bin = atob(body.replace(/\s+/g, ""));
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } else {
      const text = decodeURIComponent(body);
      bytes = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
    }
    return new Blob([bytes], { type: mime });
  }

  async function loadImageFromBlob(blob) {
    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(blob);
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          release: function () {
            try {
              bitmap.close();
            } catch (e) {
              /* 忽略 */
            }
          }
        };
      } catch (e) {
        /* 退回 <img> 解码 */
      }
    }
    const url = URL.createObjectURL(blob);
    try {
      const img = await loadImageElement(url);
      return {
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        release: function () {
          try {
            URL.revokeObjectURL(url);
          } catch (e) {
            /* 忽略 */
          }
        }
      };
    } catch (e) {
      try {
        URL.revokeObjectURL(url);
      } catch (e2) {
        /* 忽略 */
      }
      throw e;
    }
  }

  async function blobFromUrl(url) {
    if (/^data:/i.test(url)) return dataUrlToBlob(url);
    try {
      url = new URL(url, location.href).href;
    } catch (e) {
      /* 保留原值 */
    }
    const raw = await fetchBinaryGM(url);
    const buf = arrayBufferOf(raw);
    if (!buf) throw new Error("图片内容为空");
    const m = /\.(png|jpe?g|gif|webp|bmp)(?:[?#]|$)/i.exec(url);
    const type = m ? "image/" + m[1].toLowerCase().replace("jpg", "jpeg") : "application/octet-stream";
    return new Blob([buf], { type: type });
  }

  async function captureCandidate(cand) {
    const el = cand.el;
    if (cand.kind === "canvas") {
      if (!el.width || !el.height) throw new Error("画布还没有内容");
      // 先验证像素可读：被跨域内容污染的画布会在 getImageData 抛 SecurityError
      const probe = createCanvas(1, 1).getContext("2d");
      probe.drawImage(el, 0, 0, 1, 1);
      probe.getImageData(0, 0, 1, 1);
      return { source: el, width: el.width, height: el.height, release: function () {} };
    }
    if (cand.kind === "bg") {
      if (/^(data|blob):/i.test(cand.url)) {
        const img = await loadImageElement(cand.url);
        return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: function () {} };
      }
      const blob = await blobFromUrl(cand.url);
      return await loadImageFromBlob(blob);
    }
    const img = el;
    if (!img.complete || !img.naturalWidth) {
      await new Promise(function (resolve) {
        let done = false;
        function finish() {
          if (done) return;
          done = true;
          resolve();
        }
        img.addEventListener("load", finish, { once: true });
        img.addEventListener("error", finish, { once: true });
        setTimeout(finish, 2500);
      });
    }
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("图片尚未加载完成或加载失败");
    const src = img.currentSrc || img.src || "";
    let crossOrigin = false;
    try {
      crossOrigin = /^https?:/i.test(src) && new URL(src, location.href).origin !== location.origin;
    } catch (e) {
      crossOrigin = false;
    }
    if (crossOrigin) {
      try {
        // 站点已配置 CORS 时，已加载的 <img> 本身可直接读取像素，无需再下载一遍
        const probe = createCanvas(1, 1).getContext("2d");
        probe.drawImage(img, 0, 0, 1, 1);
        probe.getImageData(0, 0, 1, 1);
        return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: function () {} };
      } catch (e) {
        /* 画布被跨域内容污染：改走 GM 下载，绕过页面跨域限制 */
      }
      try {
        const blob = await blobFromUrl(src);
        return await loadImageFromBlob(blob);
      } catch (e) {
        /* 下载失败时回退直接绘制：站点已配置 CORS 时仍可读取 */
      }
    }
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: function () {} };
  }

  // 按比例缩到高 48：先逐级减半缩小保证平滑，最终画到白底画布并取出 RGBA 像素
  function drawResized(source, sw, sh, rw, rh, filter) {
    let cur = source;
    let cw = Math.max(1, Math.round(sw));
    let ch = Math.max(1, Math.round(sh));
    while (ch > rh * 2 && ch >= 96) {
      const nh = Math.max(rh, Math.round(ch / 2));
      const nw = Math.max(1, Math.round((cw * nh) / ch));
      const tmp = createCanvas(nw, nh);
      const tctx = tmp.getContext("2d");
      tctx.imageSmoothingEnabled = true;
      tctx.imageSmoothingQuality = "high";
      tctx.drawImage(cur, 0, 0, cw, ch, 0, 0, nw, nh);
      cur = tmp;
      cw = nw;
      ch = nh;
    }
    const canvas = createCanvas(rw, rh);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, rw, rh);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(cur, 0, 0, cw, ch, 0, 0, rw, rh);
    const data = ctx.getImageData(0, 0, rw, rh).data;
    if (filter && filter !== "default") return applyFilterToRgba(data, rw, rh, filter);
    return data;
  }

  function makePreviewDataUrl(source, sw, sh) {
    try {
      const maxW = 560;
      const maxH = 144;
      let scale = Math.min(1, maxW / sw, maxH / sh);
      if (scale < 0.05) scale = 0.05;
      const dw = Math.max(1, Math.round(sw * scale));
      const dh = Math.max(1, Math.round(sh * scale));
      const c = createCanvas(dw, dh);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, dw, dh);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(source, 0, 0, sw, sh, 0, 0, dw, dh);
      return c.toDataURL("image/png");
    } catch (e) {
      return "";
    }
  }

  /* ============================================================
   * 五、验证码输入框定位与填入
   * ============================================================ */
  const CAPTCHA_HINT_RE = /captcha|verify|verif|vcode|code|check|auth|sms|yzm|yanzheng|valid|token|sec/i;
  const EDITABLE_SELECTOR =
    'input, textarea, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]';

  function isEditableElement(el) {
    if (!isElement(el)) return false;
    const tag = el.tagName;
    if (tag === "TEXTAREA") return !el.disabled && !el.readOnly;
    if (tag === "INPUT") {
      if (el.disabled || el.readOnly) return false;
      const type = (el.getAttribute("type") || "text").toLowerCase();
      return ["text", "search", "tel", "url", "email", "number"].indexOf(type) !== -1;
    }
    if (el.isContentEditable) return true;
    const ce = el.getAttribute && el.getAttribute("contenteditable");
    return ce === "" || ce === "true" || ce === "plaintext-only";
  }

  function isVisibleElement(el) {
    try {
      if (!el || !el.isConnected) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      const cs = window.getComputedStyle(el);
      if (!cs || cs.display === "none" || cs.visibility === "hidden") return false;
      return true;
    } catch (e) {
      return false;
    }
  }

  function describeEditable(el) {
    const parts = [el.name || "", el.id || "", el.placeholder || ""];
    try {
      parts.push(
        el.getAttribute("aria-label") || "",
        el.getAttribute("autocomplete") || "",
        el.getAttribute("title") || ""
      );
      if (el.labels && el.labels.length) {
        for (let i = 0; i < el.labels.length; i++) {
          parts.push(String((el.labels[i].textContent || el.labels[i].innerText || "").trim()));
        }
      }
    } catch (e) {
      /* 忽略 */
    }
    if (typeof el.className === "string") parts.push(el.className);
    return parts.join(" ");
  }

  function isContentEditableLike(el) {
    if (!el) return false;
    if (el.isContentEditable) return true;
    const ce = el.getAttribute && el.getAttribute("contenteditable");
    return ce !== null && ce !== undefined && el.tagName !== "INPUT" && el.tagName !== "TEXTAREA";
  }

  function editableValue(el) {
    if (!el) return "";
    if (isContentEditableLike(el)) return String(el.textContent || "");
    return String(el.value || "");
  }

  function collectEditables(root) {
    if (!root || typeof root.querySelectorAll !== "function") return [];
    let nodes;
    try {
      nodes = root.querySelectorAll(EDITABLE_SELECTOR);
    } catch (e) {
      return [];
    }
    const out = [];
    for (let i = 0; i < nodes.length; i++) {
      if (isEditableElement(nodes[i])) out.push(nodes[i]);
    }
    return out;
  }

  function findFillTarget(candEl, preferred) {
    const profile = getSiteProfile();
    if (profile.inputSelector) {
      try {
        const custom = document.querySelectorAll(profile.inputSelector);
        for (let i = 0; i < custom.length; i++) {
          if (isEditableElement(custom[i]) && isVisibleElement(custom[i])) return custom[i];
        }
      } catch (e) {
        /* 无效选择器时回退自动匹配 */
      }
    }
    let list = [];
    if (candEl && typeof candEl.closest === "function") {
      let scope = candEl;
      for (let depth = 0; scope && depth < 7; depth++) {
        list = collectEditables(scope);
        if (list.length) break;
        scope = scope.parentElement;
      }
    }
    if (!list.length) list = collectEditables(document);
    if (!list.length) return null;
    const pref =
      preferred && isElement(preferred) && isVisibleElement(preferred) && isEditableElement(preferred)
        ? preferred
        : null;
    if (pref && list.indexOf(pref) === -1 && CAPTCHA_HINT_RE.test(describeEditable(pref))) return pref;
    let best = null;
    let bestScore = -Infinity;
    let candForm = null;
    try {
      candForm = candEl && candEl.closest ? candEl.closest("form") : null;
    } catch (e) {
      candForm = null;
    }
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      if (!isVisibleElement(el)) continue;
      let score = 0;
      if (CAPTCHA_HINT_RE.test(describeEditable(el))) score += 6;
      if (!editableValue(el).trim()) score += 3;
      if (pref === el) score += 5;
      if (candForm && el.form === candForm) score += 3;
      if (el.tagName === "INPUT") score += 1;
      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }
    return best || pref;
  }

  function fillEditable(el, text, opts) {
    const doFocus = !opts || opts.focus !== false;
    try {
      if (doFocus) {
        try {
          el.focus({ preventScroll: true });
        } catch (e) {
          el.focus();
        }
      }
      if (isContentEditableLike(el)) {
        el.textContent = text;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      }
      const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const desc = Object.getOwnPropertyDescriptor(proto, "value");
      if (desc && desc.set) desc.set.call(el, text);
      else el.value = text;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      if (doFocus) {
        try {
          el.setSelectionRange(text.length, text.length);
        } catch (e) {
          /* 部分输入类型不支持选区 */
        }
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ============================================================
   * 五之二、图形验证码自动检测
   * ============================================================ */
  let autoStates = new WeakMap();
  const autoFilledInputs = new WeakMap();
  const canvasFpCache = new WeakMap();
  const imgKeyCache = new WeakMap();
  const CANVAS_FP_TTL = 800;
  const AUTO_POLL_BASE = 2000;
  const AUTO_POLL_MAX = 30000;
  const AUTO_POLL_MAX_SEEN = 8000;
  let autoEnabled = true;
  let autoTimer = 0;
  let autoPollTimer = 0;
  let autoObserver = null;
  let autoPageWatchBound = false;
  let autoIdleScans = 0;
  let autoSawCandidate = false;
  let autoRuns = 0;
  let autoAttempts = 0;

  function hashText(text) {
    const s = String(text || "");
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h.toString(16);
  }

  // 超长 URL（尤其是 data: 图片）只取长度和首尾片段做哈希，避免每次扫描都遍历整段 base64
  function hashUrlKey(url) {
    const s = String(url || "");
    if (s.length > 256) return s.length + ":" + hashText(s.slice(0, 64) + "|" + s.slice(-64));
    return hashText(s);
  }

  function createScanCache() {
    return {
      editables: null,
      editableDescs: new Map(),
      texts: new Map(),
      attrs: new Map(),
      chains: new Map()
    };
  }

  function describeEditableCached(scan, el) {
    let d = scan.editableDescs.get(el);
    if (d === undefined) {
      d = describeEditable(el);
      scan.editableDescs.set(el, d);
    }
    return d;
  }

  // 使用 textContent 而非 innerText：后者在 DOM 刚变动或加载中会强制同步布局
  function normalizedText(node) {
    try {
      return String((node && node.textContent) || "")
        .replace(/\s+/g, " ")
        .trim();
    } catch (e) {
      return "";
    }
  }

  function normalizedTextCached(scan, node) {
    if (!node) return "";
    let t = scan.texts.get(node);
    if (t === undefined) {
      t = normalizedText(node);
      scan.texts.set(node, t);
    }
    return t;
  }

  function directTextOf(el) {
    let out = "";
    try {
      for (let i = 0; i < el.childNodes.length; i++) {
        const n = el.childNodes[i];
        if (n.nodeType === 3) out += " " + n.nodeValue;
      }
    } catch (e) {
      /* 忽略 */
    }
    return out.replace(/\s+/g, " ").trim();
  }

  function siblingTextOf(el, scan) {
    const parts = [];
    try {
      const siblings = [];
      let prev = el.previousElementSibling;
      let next = el.nextElementSibling;
      let n = 0;
      while (prev && n < 3) {
        siblings.push(prev);
        prev = prev.previousElementSibling;
        n++;
      }
      n = 0;
      while (next && n < 3) {
        siblings.push(next);
        next = next.nextElementSibling;
        n++;
      }
      for (let i = 0; i < siblings.length; i++) {
        const tag = siblings[i].tagName;
        if (tag === "IMG" || tag === "CANVAS" || tag === "SCRIPT" || tag === "STYLE" || tag === "INPUT") continue;
        const t = scan ? normalizedTextCached(scan, siblings[i]) : normalizedText(siblings[i]);
        if (t && t.length <= 160) parts.push(t);
      }
    } catch (e) {
      /* 忽略 */
    }
    return parts.join(" ");
  }

  function labelContextFor(el, scan) {
    let close = "";
    let far = "";
    const parent = el.parentElement;
    if (parent && parent !== document.body && parent !== document.documentElement) {
      close += " " + directTextOf(parent) + " " + siblingTextOf(el, scan);
      const pt = scan ? normalizedTextCached(scan, parent) : normalizedText(parent);
      if (pt && pt.length <= 200 && parent.childElementCount <= 14) close += " " + pt;
      const gp = parent.parentElement;
      if (gp && gp !== document.body && gp !== document.documentElement) {
        const gt = scan ? normalizedTextCached(scan, gp) : normalizedText(gp);
        if (gt && gt.length <= 400 && gp.childElementCount <= 24) far += " " + gt;
      }
    }
    return {
      close: close.replace(/\s+/g, " ").trim(),
      far: far.replace(/\s+/g, " ").trim()
    };
  }

  function elementAttrText(el) {
    const parts = [];
    try {
      if (el.id) parts.push(el.id);
      const cls = typeof el.className === "string" ? el.className : el.getAttribute("class") || "";
      if (cls) parts.push(cls);
      const attrs = ["name", "alt", "title", "aria-label", "placeholder", "role", "data-testid", "data-role", "data-type"];
      for (let i = 0; i < attrs.length; i++) {
        const v = el.getAttribute(attrs[i]);
        if (v) parts.push(v);
      }
      if (typeof el.getAttributeNames === "function") {
        const names = el.getAttributeNames();
        for (let j = 0; j < names.length; j++) {
          if (/^(data-|aria-)/i.test(names[j]) && attrs.indexOf(names[j]) === -1) {
            parts.push(names[j]);
            const v = el.getAttribute(names[j]);
            if (v && v.length <= 80) parts.push(v);
          }
        }
      }
    } catch (e) {
      /* 忽略 */
    }
    return parts.join(" ");
  }

  function elementAttrCached(scan, el) {
    let a = scan.attrs.get(el);
    if (a === undefined) {
      a = elementAttrText(el);
      scan.attrs.set(el, a);
    }
    return a;
  }

  // 一次扫描内共享全页可编辑元素列表，避免每个候选重复对祖先子树做 querySelectorAll
  function editableScopeInfo(el, scan) {
    let all = scan.editables;
    if (!all) {
      all = collectEditables(document);
      scan.editables = all;
    }
    if (!all.length) return { scope: null, list: all, depth: 99 };
    let scope = el.parentElement;
    let depth = 0;
    while (scope && scope !== document.body && scope !== document.documentElement && depth < 6) {
      const list = [];
      for (let i = 0; i < all.length; i++) {
        if (all[i] !== scope && scope.contains(all[i])) list.push(all[i]);
      }
      if (list.length) return { scope: scope, list: list, depth: depth };
      scope = scope.parentElement;
      depth++;
    }
    return { scope: null, list: all, depth: 99 };
  }

  function ancestorChainOf(scan, node) {
    let chain = scan.chains.get(node);
    if (!chain) {
      chain = [];
      let cur = node;
      while (cur) {
        chain.push(cur);
        cur = cur.parentElement;
      }
      scan.chains.set(node, chain);
    }
    return chain;
  }

  // 两个节点在 DOM 树中的邻居距离：同父相邻为 1，隔一个兄弟为 2，跨一层包装通常为 2~3
  function neighborDistance(a, b, scan) {
    const chainA = ancestorChainOf(scan, a);
    const chainB = ancestorChainOf(scan, b);
    let i = chainA.length - 1;
    let j = chainB.length - 1;
    while (i >= 0 && j >= 0 && chainA[i] === chainB[j]) {
      i--;
      j--;
    }
    if (i < 0 || j < 0) return 99;
    const lca = chainA[i + 1];
    const kids = lca && lca.children;
    if (!kids) return 99;
    const ia = Array.prototype.indexOf.call(kids, chainA[i]);
    const ib = Array.prototype.indexOf.call(kids, chainB[j]);
    if (ia < 0 || ib < 0) return 99;
    return i + j + Math.abs(ia - ib);
  }

  function candidateDetectionInfo(el, cand, rect, scan) {
    let src = "";
    if (cand.kind === "img") src = el.currentSrc || el.src || "";
    else if (cand.kind === "bg") src = cand.url || "";
    const ctx = editableScopeInfo(el, scan);
    let inputText = "";
    for (let i = 0; i < ctx.list.length && i < 12; i++) {
      inputText += " " + describeEditableCached(scan, ctx.list[i]);
    }
    const labels = labelContextFor(el, scan);
    const proximity = ctx.scope ? (ctx.depth === 0 ? 3 : ctx.depth === 1 ? 2 : ctx.depth <= 3 ? 1 : 0) : 0;
    const inputMatch = CAPTCHA_ATTR_RE.test(inputText) || CAPTCHA_CODE_INPUT_RE.test(inputText);
    let nearest = 99;
    for (let j = 0; j < ctx.list.length; j++) {
      const desc = describeEditableCached(scan, ctx.list[j]);
      if (!CAPTCHA_ATTR_RE.test(desc) && !CAPTCHA_CODE_INPUT_RE.test(desc)) continue;
      const dist = neighborDistance(el, ctx.list[j], scan);
      if (dist < nearest) nearest = dist;
    }
    let ancestorAttrText = "";
    try {
      const parent = el.parentElement;
      if (parent && parent !== document.body && parent !== document.documentElement) {
        ancestorAttrText += " " + elementAttrCached(scan, parent);
        const gp = parent.parentElement;
        if (gp && gp !== document.body && gp !== document.documentElement) {
          ancestorAttrText += " " + elementAttrCached(scan, gp);
        }
      }
    } catch (e) {
      /* 忽略 */
    }
    return {
      width: rect.width,
      height: rect.height,
      tag: el.tagName,
      attrText: elementAttrCached(scan, el),
      ancestorAttrText: ancestorAttrText.trim(),
      src: src,
      labelText: (labels.close + " " + labels.far).trim(),
      labelClose: CAPTCHA_LABEL_RE.test(labels.close.replace(CAPTCHA_NEGATIVE_PHRASE_RE, " ")),
      inputText: inputText,
      inputClose: proximity >= 1 && inputMatch && nearest <= 2,
      refreshHint: REFRESH_HINT_RE.test(labels.close + " " + labels.far),
      proximity: proximity
    };
  }

  function canvasFingerprint(canvas) {
    const now = Date.now();
    const cached = canvasFpCache.get(canvas);
    if (
      cached &&
      cached.w === canvas.width &&
      cached.h === canvas.height &&
      now - cached.ts < CANVAS_FP_TTL
    ) {
      return cached.key;
    }
    let key;
    try {
      const c = createCanvas(8, 8);
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 8, 8);
      ctx.drawImage(canvas, 0, 0, 8, 8);
      const d = ctx.getImageData(0, 0, 8, 8).data;
      let h = 2166136261 >>> 0;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) {
        const v = ((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]) ^ (d[i + 3] << 24);
        h ^= v;
        h = Math.imul(h, 16777619) >>> 0;
        sum = (sum + d[i] + d[i + 1] * 3 + d[i + 2] * 7) >>> 0;
      }
      key = canvas.width + "x" + canvas.height + ":" + h.toString(16) + ":" + sum.toString(16);
    } catch (e) {
      key = canvas.width + "x" + canvas.height + ":tainted";
    }
    canvasFpCache.set(canvas, { w: canvas.width, h: canvas.height, ts: now, key: key });
    return key;
  }

  function candidateKey(cand) {
    if (cand.kind === "canvas") return "canvas:" + canvasFingerprint(cand.el);
    if (cand.kind === "img") {
      const img = cand.el;
      const w = img.naturalWidth || 0;
      const h = img.naturalHeight || 0;
      const src = img.currentSrc || img.src || "";
      const cached = imgKeyCache.get(img);
      if (cached && cached.src === src && cached.w === w && cached.h === h) return cached.key;
      const key = "img:" + w + "x" + h + ":" + hashUrlKey(src);
      imgKeyCache.set(img, { src: src, w: w, h: h, key: key });
      return key;
    }
    let w = 0;
    let h = 0;
    try {
      const r = cand.el.getBoundingClientRect();
      w = Math.round(r.width);
      h = Math.round(r.height);
    } catch (e) {
      /* 忽略 */
    }
    return "bg:" + hashUrlKey(cand.url || "") + ":" + w + "x" + h;
  }

  function detectCaptchaCandidates() {
    const host = document.getElementById(HOST_ID);
    const profile = getSiteProfile();
    if (profile.imageSelector) {
      let customNodes = null;
      try {
        customNodes = document.querySelectorAll(profile.imageSelector);
      } catch (e) {
        customNodes = null;
      }
      if (customNodes && customNodes.length) {
        const customOut = [];
        for (let ci = 0; ci < customNodes.length; ci++) {
          const el = customNodes[ci];
          if (!el || el.nodeType !== 1 || el.id === HOST_ID || (host && host.contains && host.contains(el))) {
            continue;
          }
          const cand = candidateOf(el);
          if (!cand) continue;
          let rect;
          try {
            rect = el.getBoundingClientRect();
          } catch (e) {
            continue;
          }
          if (!isCandidateVisible(cand, rect)) continue;
          customOut.push({ cand: cand, el: el, score: 100, order: ci });
        }
        if (customOut.length) return customOut;
      }
    }
    const selector =
      "img, canvas, [role='img'], [style*='url('], [style*='URL('], " +
      "[class*='captcha' i], [id*='captcha' i], [class*='verify' i], [id*='verify' i], " +
      "[class*='vcode' i], [id*='vcode' i], [class*='imgcode' i], [id*='imgcode' i], " +
      "[class*='checkcode' i], [id*='checkcode' i], [class*='yzm' i], [id*='yzm' i]";
    let nodes;
    try {
      nodes = document.querySelectorAll(selector);
    } catch (e) {
      nodes = [];
    }
    const out = [];
    const seen = new Set();
    const scan = createScanCache();
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (!el || el.id === HOST_ID || (host && host.contains && host.contains(el))) continue;
      if (seen.has(el)) continue;
      seen.add(el);
      const cand = candidateOf(el);
      if (!cand) continue;
      let rect;
      try {
        rect = el.getBoundingClientRect();
      } catch (e) {
        continue;
      }
      if (!isCandidateVisible(cand, rect)) continue;
      if (!captchaSizeLooksValid(rect.width, rect.height)) continue;
      const info = candidateDetectionInfo(el, cand, rect, scan);
      const result = scoreCaptchaCandidate(info);
      if (!result.auto) continue;
      out.push({ cand: cand, el: el, score: result.score, order: i });
    }
    out.sort(function (a, b) {
      return b.score - a.score || a.order - b.order;
    });
    return out;
  }

  function scheduleAutoScan(delay) {
    if (!autoEnabled) return;
    if (autoTimer) return;
    autoTimer = setTimeout(
      function () {
        autoTimer = 0;
        autoScan();
      },
      typeof delay === "number" ? delay : 650
    );
  }

  function autoPollDelay() {
    if (autoIdleScans <= 2) return AUTO_POLL_BASE;
    const steps = Math.min(4, autoIdleScans - 2);
    const maxDelay = autoSawCandidate ? AUTO_POLL_MAX_SEEN : AUTO_POLL_MAX;
    return Math.min(maxDelay, AUTO_POLL_BASE * Math.pow(2, steps));
  }

  function scheduleAutoPoll(delay) {
    if (!autoEnabled) return;
    if (autoPollTimer) return;
    autoPollTimer = setTimeout(
      function () {
        autoPollTimer = 0;
        if (!autoEnabled) return;
        try {
          if (document.visibilityState === "hidden") return;
        } catch (e) {
          /* 忽略 */
        }
        scheduleAutoScan(0);
      },
      typeof delay === "number" ? delay : AUTO_POLL_BASE
    );
  }

  function inputAllowsAutoFill(input) {
    if (!input || !input.isConnected || !isEditableElement(input) || !isVisibleElement(input)) return false;
    const val = editableValue(input).trim();
    if (!val) return true;
    const prev = autoFilledInputs.get(input);
    return !!prev && val === String(prev).trim();
  }

  function autoScan() {
    if (!autoEnabled) return;
    if (state.picking || state.busy) {
      scheduleAutoPoll(AUTO_POLL_BASE);
      return;
    }
    try {
      if (document.visibilityState === "hidden") return;
    } catch (e) {
      /* 忽略 */
    }
    if (autoRuns >= MAX_AUTO_RUNS || autoAttempts >= MAX_AUTO_RUNS * 2) return;
    let candidates = [];
    try {
      candidates = detectCaptchaCandidates();
    } catch (e) {
      candidates = [];
    }
    if (candidates.length) autoSawCandidate = true;
    for (let i = 0; i < candidates.length; i++) {
      const item = candidates[i];
      const key = candidateKey(item.cand);
      let st = autoStates.get(item.el);
      if (!st) {
        st = { key: key, attempts: 0, done: false };
        autoStates.set(item.el, st);
      } else if (st.key !== key) {
        st.key = key;
        st.attempts = 0;
        st.done = false;
      }
      if (st.done) continue;
      if (st.attempts >= 2) {
        st.done = true;
        continue;
      }
      let input = null;
      try {
        input = findFillTarget(item.el, null);
      } catch (e) {
        input = null;
      }
      if (!input || !input.isConnected || !isEditableElement(input) || !isVisibleElement(input)) continue;
      if (!inputAllowsAutoFill(input)) continue;
      autoIdleScans = 0;
      runAutoOcr(item, st, input);
      return;
    }
    autoIdleScans++;
    scheduleAutoPoll(autoPollDelay());
  }

  /* ============================================================
   * 六、界面（Shadow DOM）
   * ============================================================ */
  const CSS = `
:host { all: initial; }
.ocr-root, .ocr-root *, .ocr-root *::before, .ocr-root *::after { box-sizing: border-box; }
.ocr-root {
  --ocr-accent: #2563eb;
  --ocr-accent-weak: rgba(37, 99, 235, .12);
  --ocr-bg: rgba(255, 255, 255, .97);
  --ocr-surface: #f1f5f9;
  --ocr-border: rgba(15, 23, 42, .12);
  --ocr-text: #0f172a;
  --ocr-muted: #64748b;
  --ocr-warn: #b45309;
  --ocr-danger: #b91c1c;
  --ocr-danger-bg: rgba(220, 38, 38, .09);
  --ocr-shadow: 0 18px 44px rgba(15, 23, 42, .24), 0 2px 8px rgba(15, 23, 42, .08);
  font-family: system-ui, -apple-system, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  color: var(--ocr-text);
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}
@media (prefers-color-scheme: dark) {
  .ocr-root {
    --ocr-accent: #60a5fa;
    --ocr-accent-weak: rgba(96, 165, 250, .16);
    --ocr-bg: rgba(24, 24, 30, .97);
    --ocr-surface: #26262f;
    --ocr-border: rgba(255, 255, 255, .12);
    --ocr-text: #f1f5f9;
    --ocr-muted: #94a3b8;
    --ocr-warn: #fbbf24;
    --ocr-danger: #fca5a5;
    --ocr-danger-bg: rgba(248, 113, 113, .14);
    --ocr-shadow: 0 18px 44px rgba(0, 0, 0, .55), 0 2px 8px rgba(0, 0, 0, .3);
  }
}
.ocr-fab {
  position: fixed; left: 0; top: 0; display: inline-flex; align-items: center; gap: 6px;
  height: 36px; padding: 0 13px 0 11px; border: 0; border-radius: 999px;
  background: linear-gradient(135deg, #2563eb, #4f46e5); color: #fff;
  font: inherit; font-size: 12px; font-weight: 700; letter-spacing: .06em;
  cursor: pointer; pointer-events: auto; user-select: none; -webkit-user-select: none;
  box-shadow: 0 6px 18px rgba(37, 99, 235, .4), 0 1px 3px rgba(15, 23, 42, .2);
  opacity: .9; transition: opacity .18s ease, box-shadow .18s ease, transform .18s ease;
  touch-action: none; -webkit-tap-highlight-color: transparent;
}
.ocr-fab:hover { opacity: 1; box-shadow: 0 8px 22px rgba(37, 99, 235, .52), 0 1px 3px rgba(15, 23, 42, .25); }
.ocr-fab:active { transform: scale(.96); }
.ocr-fab:focus-visible { outline: 2px solid #93c5fd; outline-offset: 2px; }
.ocr-fab.dragging { transition: none; cursor: grabbing; opacity: 1; }
.ocr-fab.active { background: linear-gradient(135deg, #dc2626, #e11d48); box-shadow: 0 0 0 4px rgba(220, 38, 38, .22), 0 8px 22px rgba(220, 38, 38, .45); opacity: 1; }
.ocr-fab.dropping { box-shadow: 0 0 0 4px rgba(37, 99, 235, .28), 0 10px 26px rgba(37, 99, 235, .5); opacity: 1; }
.ocr-fab svg { width: 16px; height: 16px; flex: none; }
.ocr-fab.hidden { display: none; }
.ocr-highlight {
  position: fixed; display: none; pointer-events: none; border: 2px solid #2563eb; border-radius: 6px;
  background: rgba(37, 99, 235, .16);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .65);
  z-index: 2147483645;
}
.ocr-highlight.show { display: block; }
.ocr-highlight-tag {
  position: absolute; left: -2px; top: -24px; height: 20px; padding: 0 7px;
  border-radius: 5px 5px 5px 0; background: #2563eb; color: #fff;
  font-size: 11px; font-weight: 700; line-height: 20px; letter-spacing: .03em; white-space: nowrap;
}
.ocr-hint {
  position: fixed; top: 18px; left: 50%; transform: translateX(-50%) translateY(-6px);
  max-width: calc(100vw - 32px); padding: 8px 16px; border-radius: 999px;
  background: rgba(15, 23, 42, .93); color: #fff; font-size: 13px;
  box-shadow: 0 8px 24px rgba(15, 23, 42, .3); opacity: 0; pointer-events: none;
  transition: opacity .18s ease, transform .18s ease;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; z-index: 2147483646;
}
.ocr-hint.show { opacity: 1; transform: translateX(-50%) translateY(0); }
.ocr-panel {
  position: fixed; right: 16px; bottom: 72px; width: 320px; max-width: calc(100vw - 24px);
  background: var(--ocr-bg); border: 1px solid var(--ocr-border); border-radius: 16px;
  box-shadow: var(--ocr-shadow); pointer-events: auto; overflow: hidden;
  backdrop-filter: blur(14px) saturate(1.2); -webkit-backdrop-filter: blur(14px) saturate(1.2);
  display: none; z-index: 2147483647; animation: ocr-in .18s ease-out;
}
.ocr-panel.show { display: block; }
@keyframes ocr-in { from { opacity: 0; transform: translateY(8px) scale(.98); } to { opacity: 1; transform: none; } }
.ocr-head { display: flex; align-items: center; justify-content: space-between; padding: 11px 10px 10px 16px; border-bottom: 1px solid var(--ocr-border); }
.ocr-title { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; letter-spacing: .02em; }
.ocr-badge { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; background: var(--ocr-accent-weak); color: var(--ocr-accent); font-size: 11px; font-weight: 700; letter-spacing: .02em; }
.ocr-head-btns { display: flex; align-items: center; gap: 2px; }
.ocr-auto-toggle { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; margin-right: 3px; border: 1px solid var(--ocr-border); border-radius: 999px; background: transparent; color: var(--ocr-muted); font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; transition: background .15s ease, color .15s ease, border-color .15s ease; white-space: nowrap; }
.ocr-auto-toggle::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; opacity: .55; }
.ocr-auto-toggle[aria-checked="true"] { background: var(--ocr-accent-weak); border-color: transparent; color: var(--ocr-accent); }
.ocr-auto-toggle[aria-checked="true"]::before { background: #16a34a; opacity: 1; }
.ocr-auto-toggle:hover { border-color: var(--ocr-accent); }
.ocr-auto-toggle:focus-visible { outline: 2px solid var(--ocr-accent); outline-offset: 2px; }
.ocr-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 8px; background: transparent; color: var(--ocr-muted); cursor: pointer; transition: background .15s ease, color .15s ease; }
.ocr-icon-btn:hover { background: var(--ocr-surface); color: var(--ocr-text); }
.ocr-icon-btn svg { width: 16px; height: 16px; }
.ocr-icon-btn:focus-visible, .ocr-btn:focus-visible, .ocr-result:focus-visible { outline: 2px solid var(--ocr-accent); outline-offset: 2px; }
.ocr-body { padding: 14px 16px 16px; max-height: calc(100vh - 140px); overflow-y: auto; }
.ocr-status { display: none; margin-bottom: 12px; }
.ocr-status.show { display: block; }
.ocr-status-text { display: flex; align-items: center; gap: 8px; color: var(--ocr-muted); font-size: 12px; margin-bottom: 8px; word-break: break-word; }
.ocr-status-text::before { content: ""; width: 12px; height: 12px; border: 2px solid var(--ocr-accent-weak); border-top-color: var(--ocr-accent); border-radius: 50%; animation: ocr-spin .8s linear infinite; flex: none; }
@keyframes ocr-spin { to { transform: rotate(360deg); } }
.ocr-progress { height: 4px; border-radius: 999px; background: var(--ocr-surface); overflow: hidden; display: none; }
.ocr-progress.show { display: block; }
.ocr-progress > i { display: block; height: 100%; width: 0%; border-radius: inherit; background: var(--ocr-accent); transition: width .2s ease; }
.ocr-preview { display: none; margin-bottom: 12px; padding: 8px; border-radius: 10px; background: #fff; border: 1px solid var(--ocr-border); text-align: center; }
.ocr-preview.show { display: block; }
.ocr-preview img { display: block; max-width: 100%; max-height: 72px; margin: 0 auto; border-radius: 4px; }
.ocr-result { display: none; padding: 12px 14px; border-radius: 12px; background: var(--ocr-surface); border: 1px solid var(--ocr-border); font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace; font-size: 26px; font-weight: 700; line-height: 1.3; letter-spacing: .08em; word-break: break-all; white-space: pre-wrap; user-select: all; -webkit-user-select: all; min-height: 54px; max-height: 160px; overflow-y: auto; }
.ocr-result.show { display: block; }
.ocr-result.empty { color: var(--ocr-muted); font-family: inherit; font-size: 14px; font-weight: 500; letter-spacing: 0; }
.ocr-meta { margin: 10px 2px 0; font-size: 12px; color: var(--ocr-muted); min-height: 18px; }
.ocr-meta.warn { color: var(--ocr-warn); }
.ocr-meta.hidden { display: none; }
.ocr-error { display: none; padding: 10px 12px; border-radius: 10px; background: var(--ocr-danger-bg); color: var(--ocr-danger); font-size: 12px; line-height: 1.55; word-break: break-word; }
.ocr-error.show { display: block; }
.ocr-actions { display: none; gap: 8px; margin-top: 14px; }
.ocr-actions.show { display: flex; }
.ocr-btn { flex: 1; height: 34px; padding: 0 12px; border-radius: 9px; border: 1px solid var(--ocr-border); background: transparent; color: var(--ocr-text); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; transition: background .15s ease, border-color .15s ease, transform .1s ease, opacity .15s ease; white-space: nowrap; }
.ocr-btn:hover { background: var(--ocr-surface); }
.ocr-btn:active { transform: scale(.98); }
.ocr-btn.primary { background: #2563eb; border-color: #2563eb; color: #fff; }
.ocr-btn.primary:hover { background: #1d4ed8; border-color: #1d4ed8; }
.ocr-btn.success { background: #16a34a; border-color: #16a34a; color: #fff; }
.ocr-btn:disabled { opacity: .45; cursor: not-allowed; }
.ocr-btn:disabled:hover { background: transparent; }
.ocr-btn.primary:disabled:hover { background: #2563eb; }
.ocr-profile { margin-top: 14px; padding-top: 10px; border-top: 1px solid var(--ocr-border); font-size: 12px; color: var(--ocr-muted); }
.ocr-profile summary { cursor: pointer; font-weight: 600; color: var(--ocr-muted); user-select: none; padding: 2px 0; }
.ocr-profile summary:focus-visible { outline: 2px solid var(--ocr-accent); outline-offset: 2px; border-radius: 4px; }
.ocr-prof-row { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
.ocr-prof-row > label:first-child { flex: none; width: 68px; color: var(--ocr-muted); }
.ocr-profile input[type="text"], .ocr-profile input[type="number"], .ocr-profile select { flex: 1; min-width: 0; height: 28px; padding: 0 8px; border: 1px solid var(--ocr-border); border-radius: 7px; background: var(--ocr-surface); color: var(--ocr-text); font: inherit; font-size: 12px; }
.ocr-profile input:focus-visible, .ocr-profile select:focus-visible { outline: 2px solid var(--ocr-accent); outline-offset: 1px; }
.ocr-prof-check { display: inline-flex; align-items: center; gap: 6px; color: var(--ocr-muted); cursor: pointer; }
.ocr-prof-check input { margin: 0; accent-color: var(--ocr-accent); }
.ocr-prof-btns { display: flex; gap: 8px; margin-top: 10px; }
.ocr-prof-btns .ocr-btn { height: 30px; font-size: 12px; }
.ocr-profile-hint { margin-top: 6px; font-size: 11px; color: var(--ocr-muted); line-height: 1.4; }
@media (max-width: 380px) {
  .ocr-panel { right: 12px; bottom: 64px; width: calc(100vw - 24px); }
}
@media (prefers-reduced-motion: reduce) {
  .ocr-fab, .ocr-highlight, .ocr-hint, .ocr-panel, .ocr-btn, .ocr-auto-toggle { transition: none; animation: none; }
  .ocr-status-text::before { animation: none; }
}
`;

  const HTML = `
<div class="ocr-root">
  <div class="ocr-highlight"><span class="ocr-highlight-tag">OCR · 点击识别</span></div>
  <div class="ocr-hint" role="status"></div>
  <button type="button" class="ocr-fab" aria-label="OCR 识别验证码" title="OCR 识别验证码（点击后点选图片；右键选择图片文件；可拖动）">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2"/><path d="M20 8V6a2 2 0 0 0-2-2h-2"/><path d="M4 16v2a2 2 0 0 0 2 2h2"/><path d="M20 16v2a2 2 0 0 1-2 2h-2"/><path d="M8 12h8"/><path d="M8 9h8"/><path d="M8 15h5"/></svg>
    <span>OCR</span>
  </button>
  <section class="ocr-panel" role="dialog" aria-label="验证码识别">
    <header class="ocr-head">
      <div class="ocr-title"><span>验证码识别</span><span class="ocr-badge">PP-OCRv6</span></div>
      <div class="ocr-head-btns">
        <button type="button" class="ocr-auto-toggle" role="switch" aria-checked="true" aria-label="自动检测并填充验证码" title="自动检测并填充：已开启（点击关闭）">自动</button>
        <button type="button" class="ocr-icon-btn" data-act="upload" aria-label="选择图片文件" title="选择图片文件"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg></button>
        <button type="button" class="ocr-icon-btn" data-act="close" aria-label="关闭" title="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6 6 18"/></svg></button>
      </div>
    </header>
    <div class="ocr-body">
      <div class="ocr-status"><div class="ocr-status-text"></div><div class="ocr-progress"><i></i></div></div>
      <div class="ocr-preview"><img alt="待识别图片预览"></div>
      <div class="ocr-result" tabindex="0" aria-live="polite"></div>
      <div class="ocr-meta hidden"></div>
      <div class="ocr-error" role="alert"></div>
      <div class="ocr-actions">
        <button type="button" class="ocr-btn primary" data-act="copy">复制</button>
        <button type="button" class="ocr-btn" data-act="fill" disabled>填入输入框</button>
      </div>
      <details class="ocr-profile">
        <summary>本站设置（字符集 / 预处理 / 选择器）</summary>
        <div class="ocr-prof-row"><label>字符集</label><select data-prof="charset">
          <option value="any">不限（全字符集）</option>
          <option value="alnum">字母 + 数字</option>
          <option value="alnumLower">字母 + 数字（转小写）</option>
          <option value="digits">纯数字</option>
          <option value="lower">小写字母</option>
          <option value="upper">大写字母</option>
        </select></div>
        <div class="ocr-prof-row"><label>自定义</label><input data-prof="customCharset" type="text" placeholder="留空用左侧预设；非空则仅允许这些字符" maxlength="120" spellcheck="false"></div>
        <div class="ocr-prof-row"><label>长度</label><input data-prof="length" type="number" min="0" max="16" step="1" placeholder="0 = 不限"></div>
        <div class="ocr-prof-row"><label>预处理</label><select data-prof="preprocess">
          <option value="default">原图</option>
          <option value="contrast">对比度增强</option>
          <option value="otsu">灰度二值化</option>
          <option value="denoise">灰度中值去噪</option>
        </select></div>
        <div class="ocr-prof-row"><label>算式</label><label class="ocr-prof-check"><input data-prof="arithmetic" type="checkbox" checked> 自动计算 3+5=? 类验证码</label></div>
        <div class="ocr-prof-row"><label>图片选择器</label><input data-prof="imageSelector" type="text" placeholder="留空自动检测，如 #captcha-img" maxlength="200" spellcheck="false"></div>
        <div class="ocr-prof-row"><label>输入框选择器</label><input data-prof="inputSelector" type="text" placeholder="留空自动匹配，如 #captcha-input" maxlength="200" spellcheck="false"></div>
        <div class="ocr-prof-btns">
          <button type="button" class="ocr-btn primary" data-act="saveProfile">保存本站配置</button>
          <button type="button" class="ocr-btn" data-act="clearProfile">清除</button>
        </div>
        <div class="ocr-profile-hint">配置仅保存在本机（按当前站点域名）。低置信度时会自动用备用预处理重跑一次。</div>
      </details>
    </div>
  </section>
  <input type="file" class="ocr-file" accept="image/*" hidden>
</div>
`;

  const state = {
    picking: false,
    busy: false,
    fabPos: null,
    lastEditable: null,
    lastText: "",
    fillTarget: null,
    previewUrl: ""
  };
  let ui = null;
  let suppressClick = false;
  let hintTimer = 0;
  let pickRaf = 0;
  let pickPoint = null;
  let hoveredCandidate = null;
  let highlightKey = "";
  let idleUiScheduled = false;

  function ensureUI() {
    if (ui && ui.host && ui.host.isConnected) return ui;
    if (document.getElementById(HOST_ID)) return null;
    const host = document.createElement("div");
    host.id = HOST_ID;
    host.style.cssText =
      "position:fixed;left:0;top:0;width:100%;height:100%;margin:0;padding:0;border:0;" +
      "background:transparent;pointer-events:none;overflow-anchor:none;z-index:2147483647;";
    (document.documentElement || document.body).appendChild(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = "<style>" + CSS + "</style>" + HTML;
    ui = {
      host: host,
      root: root,
      fab: root.querySelector(".ocr-fab"),
      highlight: root.querySelector(".ocr-highlight"),
      hint: root.querySelector(".ocr-hint"),
      panel: root.querySelector(".ocr-panel"),
      status: root.querySelector(".ocr-status"),
      statusText: root.querySelector(".ocr-status-text"),
      progress: root.querySelector(".ocr-progress"),
      progressBar: root.querySelector(".ocr-progress > i"),
      preview: root.querySelector(".ocr-preview"),
      previewImg: root.querySelector(".ocr-preview img"),
      result: root.querySelector(".ocr-result"),
      meta: root.querySelector(".ocr-meta"),
      error: root.querySelector(".ocr-error"),
      actions: root.querySelector(".ocr-actions"),
      copyBtn: root.querySelector('[data-act="copy"]'),
      fillBtn: root.querySelector('[data-act="fill"]'),
      autoBtn: root.querySelector(".ocr-auto-toggle"),
      uploadBtn: root.querySelector('[data-act="upload"]'),
      closeBtn: root.querySelector('[data-act="close"]'),
      fileInput: root.querySelector(".ocr-file")
    };
    highlightKey = "";
    fillProfileForm();
    bindUI();
    applyFabVisibility();
    restorePosition();
    updateAutoToggle();
    return ui;
  }

  function readProfileForm() {
    if (!ui) return normalizeSiteProfile(null);
    const q = function (name) {
      return ui.root.querySelector('[data-prof="' + name + '"]');
    };
    const value = function (name, fallback) {
      const el = q(name);
      return el ? el.value : fallback;
    };
    const arith = q("arithmetic");
    return normalizeSiteProfile({
      charset: value("charset", "any"),
      customCharset: value("customCharset", ""),
      length: value("length", 0),
      preprocess: value("preprocess", "default"),
      arithmetic: arith ? !!arith.checked : true,
      imageSelector: value("imageSelector", ""),
      inputSelector: value("inputSelector", "")
    });
  }

  function fillProfileForm(profile) {
    if (!ui) return;
    const p = normalizeSiteProfile(profile || getSiteProfile());
    const q = function (name) {
      return ui.root.querySelector('[data-prof="' + name + '"]');
    };
    const set = function (name, val) {
      const el = q(name);
      if (el) el.value = val;
    };
    set("charset", p.charset);
    set("customCharset", p.customCharset);
    set("length", p.length ? String(p.length) : "");
    set("preprocess", p.preprocess);
    set("imageSelector", p.imageSelector);
    set("inputSelector", p.inputSelector);
    const arith = q("arithmetic");
    if (arith) arith.checked = p.arithmetic !== false;
  }

  // 把整套 Shadow DOM 的创建推迟到首屏渲染后的空闲时间；用户操作或检测到候选时会立即创建
  function scheduleIdleUI() {
    if (ui || idleUiScheduled) return;
    idleUiScheduled = true;
    const create = function () {
      if (ui) return;
      if (ensureUI()) updateAutoToggle();
    };
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(create, { timeout: 1500 });
    } else {
      setTimeout(create, 300);
    }
  }

  function applyFabVisibility() {
    if (!ui) return;
    const show = store.get(KEY_SHOW_FAB, true) !== false;
    ui.fab.classList.toggle("hidden", !show);
  }

  function toggleFab() {
    ensureUI();
    const show = store.get(KEY_SHOW_FAB, true) === false;
    store.set(KEY_SHOW_FAB, show);
    applyFabVisibility();
    showHint(show ? "已显示 OCR 悬浮按钮" : "已隐藏 OCR 悬浮按钮，可从脚本菜单重新打开", { ms: 2400 });
  }

  function defaultFabPos() {
    return {
      left: Math.max(8, window.innerWidth - 24 - 78),
      top: Math.max(8, window.innerHeight - 28 - 36)
    };
  }

  function applyFabPos(pos) {
    if (!ui) return pos;
    const w = ui.fab.offsetWidth || 78;
    const h = ui.fab.offsetHeight || 36;
    const left = clamp(Math.round(pos.left), 4, Math.max(4, window.innerWidth - w - 4));
    const top = clamp(Math.round(pos.top), 4, Math.max(4, window.innerHeight - h - 4));
    ui.fab.style.left = left + "px";
    ui.fab.style.top = top + "px";
    state.fabPos = { left: left, top: top };
    return state.fabPos;
  }

  function restorePosition() {
    const saved = store.get(KEY_POS, null);
    if (saved && typeof saved.left === "number" && typeof saved.top === "number") applyFabPos(saved);
    else applyFabPos(defaultFabPos());
  }

  function showHint(text, opts) {
    if (!ensureUI()) return;
    clearTimeout(hintTimer);
    if (ui.hint.textContent !== text) ui.hint.textContent = text;
    ui.hint.classList.add("show");
    if (!opts || !opts.sticky) {
      hintTimer = setTimeout(function () {
        if (ui && !state.picking) ui.hint.classList.remove("show");
      }, (opts && opts.ms) || 2200);
    }
  }

  function hideHint() {
    clearTimeout(hintTimer);
    if (ui) ui.hint.classList.remove("show");
  }

  function updateAutoToggle() {
    if (!ui || !ui.autoBtn) return;
    ui.autoBtn.setAttribute("aria-checked", autoEnabled ? "true" : "false");
    ui.autoBtn.title = autoEnabled
      ? "自动检测并填充：已开启（点击关闭）"
      : "自动检测并填充：已关闭（点击开启）";
  }

  function setAutoEnabled(on) {
    autoEnabled = !!on;
    store.set(KEY_AUTO, autoEnabled);
    ensureUI();
    updateAutoToggle();
    if (autoEnabled) {
      autoIdleScans = 0;
      autoSawCandidate = false;
      startAutoWatch();
      scheduleAutoScan(300);
      showHint("自动检测并填充已开启", { ms: 1800 });
    } else {
      stopAutoWatch();
      showHint("自动检测并填充已关闭", { ms: 1800 });
    }
  }

  function retryFilterFor(primary) {
    if (primary === "contrast") return "otsu";
    if (primary === "default") return "contrast";
    return "contrast";
  }

  async function runModelPass(session, O, rgba, shape, options) {
    const inputData = buildInputTensorData(rgba, shape.resizedW, shape.width);
    const tensor = new O.Tensor("float32", inputData, [1, 3, REC_HEIGHT, shape.width]);
    const feed = {};
    feed[(session.inputNames && session.inputNames[0]) || "x"] = tensor;
    const out = await session.run(feed);
    const outName = (session.outputNames && session.outputNames[0]) || "fetch_name_0";
    const output = out[outName];
    return decodeCtc(output.data, output.dims, DICT, options);
  }

  // 可插拔识别管线：捕获图 → 预处理方案 → ONNX 模型 → 约束解码 → 后处理（算式/备注）
  async function recognizeCaptured(captured, profile, onStatus) {
    const p = profile || getSiteProfile();
    const shape = computeInputShape(captured.width, captured.height);
    const primaryFilter = p.preprocess || "default";
    let firstRgba;
    try {
      firstRgba = drawResized(
        captured.source,
        captured.width,
        captured.height,
        shape.resizedW,
        REC_HEIGHT,
        primaryFilter
      );
    } catch (e) {
      throw new Error("无法读取图片像素（可能受跨域限制）。可尝试右键图片选择「复制图片」，再用菜单「识别剪贴板图片」。");
    }
    const session = await ensureSession(onStatus);
    const O = getOrt();
    if (!O) throw new Error("ONNX 运行时不可用");
    if (onStatus) onStatus({ text: "正在识别…", percent: null });
    const options = profileDecodeOptions(p);
    const now = function () {
      return window.performance && typeof performance.now === "function" ? performance.now() : Date.now();
    };
    const t0 = now();
    let best = await runModelPass(session, O, firstRgba, shape, options);
    let bestFilter = primaryFilter;
    let passes = 1;
    if (!best.text || best.score < LOW_SCORE_RETRY) {
      const altFilter = retryFilterFor(primaryFilter);
      if (altFilter !== primaryFilter) {
        if (onStatus) onStatus({ text: "置信度较低，尝试备用预处理…", percent: null });
        let altRgba = null;
        try {
          altRgba = drawResized(
            captured.source,
            captured.width,
            captured.height,
            shape.resizedW,
            REC_HEIGHT,
            altFilter
          );
        } catch (e) {
          altRgba = null;
        }
        if (altRgba) {
          const alt = await runModelPass(session, O, altRgba, shape, options);
          passes++;
          if (alt.text && (!best.text || alt.score > best.score + 1e-9)) {
            best = alt;
            bestFilter = altFilter;
          }
        }
      }
    }
    const elapsed = Math.max(0, now() - t0);
    let text = best.text || "";
    let arithmetic = null;
    const notes = [];
    if (p.arithmetic && text) {
      arithmetic = evaluateArithmetic(text);
      if (arithmetic) {
        text = arithmetic.result;
        notes.push("算式 " + arithmetic.expression + " → " + arithmetic.result);
      }
    }
    if (passes > 1) notes.push("备用预处理：" + (FILTER_LABELS[bestFilter] || bestFilter));
    return {
      text: text,
      rawText: best.text || "",
      score: best.score || 0,
      tokens: best.tokens || 0,
      ms: elapsed,
      filter: bestFilter,
      passes: passes,
      arithmetic: arithmetic,
      note: notes.join(" · ")
    };
  }

  async function runAutoOcr(item, st, input) {
    if (state.busy) return;
    state.busy = true;
    st.attempts++;
    autoAttempts++;
    let captured = null;
    try {
      showHint("检测到验证码，正在本地识别…", { ms: 2200 });
      captured = await captureCandidate(item.cand);
      const profile = getSiteProfile();
      const res = await recognizeCaptured(captured, profile, function (info) {
        if (!info) return;
        const pct = typeof info.percent === "number" ? " " + info.percent + "%" : "";
        showHint((info.text || "正在加载识别模型…") + pct, { ms: 2600 });
      });
      const text = res.text;
      const pct = Math.round((res.score || 0) * 100);
      const elapsed = Math.round(res.ms);
      if (!text) {
        st.done = true;
        showHint("检测到验证码，但未识别到文字，可点击 OCR 手动重试", { ms: 3200 });
        return;
      }
      if (res.score < AUTO_MIN_SCORE) {
        st.done = true;
        showHint(
          "识别结果置信度较低（" + pct + "%）：" + text + "，已跳过自动填入，可点击 OCR 手动确认",
          { ms: 4200 }
        );
        return;
      }
      if (!input.isConnected || !isEditableElement(input)) {
        st.done = true;
        showHint("识别到验证码：" + text + "，但输入框已不可用", { ms: 3000 });
        return;
      }
      if (!inputAllowsAutoFill(input)) {
        st.done = true;
        return;
      }
      const ok = fillEditable(input, text, { focus: false });
      if (ok) {
        st.done = true;
        autoFilledInputs.set(input, text);
        autoRuns++;
        showHint("已自动填入验证码：" + text + " · " + pct + "% · " + elapsed + " ms", { ms: 3400 });
      } else {
        st.done = true;
        showHint("识别到验证码：" + text + "，但自动填入失败，可点击 OCR 手动复制", { ms: 3200 });
      }
    } catch (e) {
      if (st.attempts >= 2) st.done = true;
      showHint("自动识别失败：" + friendlyError(e), { ms: 3800 });
    } finally {
      if (captured && captured.release) {
        try {
          captured.release();
        } catch (e) {
          /* 忽略 */
        }
      }
      state.busy = false;
      scheduleAutoScan(900);
    }
  }

  function startAutoWatch() {
    if (!autoEnabled) return;
    if (!autoObserver) {
      try {
        autoObserver = new MutationObserver(function () {
          if (!autoEnabled) return;
          scheduleAutoScan(650);
        });
        autoObserver.observe(document.documentElement || document, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["src", "srcset"]
        });
      } catch (e) {
        autoObserver = null;
      }
    }
    if (!autoPageWatchBound) {
      autoPageWatchBound = true;
      document.addEventListener("visibilitychange", function () {
        if (autoEnabled && document.visibilityState === "visible") scheduleAutoScan(400);
      });
      window.addEventListener("load", function () {
        if (autoEnabled) scheduleAutoScan(500);
      });
    }
    scheduleAutoScan(700);
  }

  function stopAutoWatch() {
    if (autoObserver) {
      try {
        autoObserver.disconnect();
      } catch (e) {
        /* 忽略 */
      }
      autoObserver = null;
    }
    if (autoPollTimer) {
      clearTimeout(autoPollTimer);
      autoPollTimer = 0;
    }
    if (autoTimer) {
      clearTimeout(autoTimer);
      autoTimer = 0;
    }
  }

  function setStatus(text, percent) {
    if (!ui) return;
    ui.status.classList.add("show");
    ui.statusText.textContent = text;
    if (typeof percent === "number") {
      ui.progress.classList.add("show");
      ui.progressBar.style.width = Math.round(clamp(percent, 0, 100)) + "%";
    } else {
      ui.progress.classList.remove("show");
      ui.progressBar.style.width = "0%";
    }
  }

  function hideStatus() {
    if (!ui) return;
    ui.status.classList.remove("show");
    ui.progress.classList.remove("show");
  }

  function resetPanel() {
    if (!ui) return;
    hideStatus();
    ui.preview.classList.remove("show");
    ui.previewImg.removeAttribute("src");
    ui.result.classList.remove("show");
    ui.result.textContent = "";
    ui.meta.classList.add("hidden");
    ui.meta.textContent = "";
    ui.error.classList.remove("show");
    ui.error.textContent = "";
    ui.actions.classList.remove("show");
    ui.copyBtn.textContent = "复制";
    ui.copyBtn.classList.remove("success");
    ui.copyBtn.disabled = true;
    ui.fillBtn.disabled = true;
    ui.fillBtn.title = "";
  }

  function openPanel() {
    if (ui) ui.panel.classList.add("show");
  }

  function closePanel() {
    if (ui) ui.panel.classList.remove("show");
  }

  function showPreview(dataUrl) {
    if (!ui) return;
    if (!dataUrl) {
      ui.preview.classList.remove("show");
      return;
    }
    ui.previewImg.src = dataUrl;
    ui.preview.classList.add("show");
  }

  function updateFillBtn() {
    if (!ui) return;
    const target = state.fillTarget;
    const can = !!(target && target.isConnected && isEditableElement(target));
    ui.fillBtn.disabled = !can;
    ui.fillBtn.title = can ? "填入之前聚焦的输入框或验证码输入框" : "未找到可填入的输入框";
  }

  function showResult(res) {
    if (!ui) return;
    hideStatus();
    ui.error.classList.remove("show");
    ui.result.textContent = res.text || "未识别到文字";
    ui.result.classList.toggle("empty", !res.text);
    ui.result.classList.add("show");
    if (res.text) {
      const pct = Math.round((res.score || 0) * 100);
      ui.meta.textContent = "置信度 " + pct + "% · 耗时 " + res.ms + " ms" + (res.note ? " · " + res.note : "");
      ui.meta.classList.toggle("warn", res.score < 0.8);
    } else {
      ui.meta.textContent = "耗时 " + res.ms + " ms" + (res.note ? " · " + res.note : "");
      ui.meta.classList.remove("warn");
    }
    ui.meta.classList.remove("hidden");
    ui.actions.classList.add("show");
    ui.copyBtn.disabled = !res.text;
    ui.copyBtn.textContent = "复制";
    ui.copyBtn.classList.remove("success");
    updateFillBtn();
    if (!res.text) {
      ui.fillBtn.disabled = true;
      ui.fillBtn.title = "没有可填入的文字";
    }
  }

  function showError(message) {
    if (!ui) return;
    hideStatus();
    ui.result.classList.remove("show");
    ui.meta.classList.add("hidden");
    ui.actions.classList.remove("show");
    ui.error.textContent = message || "识别失败";
    ui.error.classList.add("show");
  }

  async function copyText(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {
      /* 退回 execCommand */
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;";
      (document.body || document.documentElement).appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand("copy");
      ta.remove();
      return !!ok;
    } catch (e) {
      return false;
    }
  }

  let pageStyleEl = null;
  function setPickingCursor(on) {
    try {
      if (on) {
        if (!pageStyleEl) {
          pageStyleEl = document.getElementById(PAGE_STYLE_ID);
          if (!pageStyleEl) {
            pageStyleEl = document.createElement("style");
            pageStyleEl.id = PAGE_STYLE_ID;
            pageStyleEl.textContent =
              "html.wb-ocr-picking, html.wb-ocr-picking *{cursor:crosshair !important;}";
            (document.head || document.documentElement).appendChild(pageStyleEl);
          }
        }
        document.documentElement.classList.add("wb-ocr-picking");
      } else {
        document.documentElement.classList.remove("wb-ocr-picking");
        if (pageStyleEl && pageStyleEl.parentNode) pageStyleEl.parentNode.removeChild(pageStyleEl);
        pageStyleEl = null;
      }
    } catch (e) {
      /* 忽略 */
    }
  }

  function positionHighlight(c) {
    if (!ui) return;
    if (!c) {
      if (highlightKey !== "") {
        highlightKey = "";
        ui.highlight.classList.remove("show");
      }
      return;
    }
    try {
      const r = c.el.getBoundingClientRect();
      const left = Math.round(r.left);
      const top = Math.round(r.top);
      const width = Math.max(1, Math.round(r.width));
      const height = Math.max(1, Math.round(r.height));
      const key = left + "," + top + "," + width + "," + height + "," + (c.kind || "");
      if (key === highlightKey) return;
      highlightKey = key;
      ui.highlight.style.left = left + "px";
      ui.highlight.style.top = top + "px";
      ui.highlight.style.width = width + "px";
      ui.highlight.style.height = height + "px";
      ui.highlight.classList.add("show");
    } catch (e) {
      highlightKey = "";
      ui.highlight.classList.remove("show");
    }
  }

  function onPickMove(e) {
    pickPoint = { x: e.clientX, y: e.clientY };
    if (pickRaf) return;
    pickRaf = requestAnimationFrame(function () {
      pickRaf = 0;
      if (!state.picking || !pickPoint || !ui) return;
      const list = document.elementsFromPoint ? document.elementsFromPoint(pickPoint.x, pickPoint.y) : [];
      if (list[0] && list[0].id === HOST_ID) {
        hoveredCandidate = null;
        positionHighlight(null);
        return;
      }
      const c = findCandidateAt(pickPoint.x, pickPoint.y);
      if (c !== hoveredCandidate) {
        hoveredCandidate = c;
        positionHighlight(c);
      } else if (c) {
        positionHighlight(c);
      }
    });
  }

  function onPickClick(e) {
    if (!state.picking) return;
    const path = typeof e.composedPath === "function" ? e.composedPath() : [];
    if (ui && path.indexOf(ui.host) !== -1) return;
    // 选图模式下拦截页面自身的点击，避免误触链接或按钮
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
    const c = findCandidateAt(e.clientX, e.clientY);
    if (!c) {
      showHint("这里没有可识别的图片，请点击 <img>、<canvas> 或带背景图的元素", { ms: 2400 });
      return;
    }
    const preferred = state.lastEditable;
    stopPick();
    runOcrCandidate(c, preferred);
  }

  function onPickMouseDown(e) {
    if (!state.picking) return;
    const path = typeof e.composedPath === "function" ? e.composedPath() : [];
    if (ui && path.indexOf(ui.host) !== -1) return;
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
  }

  function onKeyDown(e) {
    if (e.key !== "Escape" && e.key !== "Esc") return;
    if (state.picking) {
      e.preventDefault();
      e.stopPropagation();
      stopPick();
      showHint("已取消选择", { ms: 1400 });
    } else if (ui && ui.panel.classList.contains("show")) {
      closePanel();
    }
  }

  function onPickScroll() {
    hoveredCandidate = null;
    positionHighlight(null);
  }

  function startPick() {
    if (!ensureUI()) return;
    if (state.busy) {
      showHint("正在识别中，请稍候", { ms: 1600 });
      return;
    }
    closePanel();
    state.picking = true;
    hoveredCandidate = null;
    pickPoint = null;
    ui.fab.classList.add("active");
    setPickingCursor(true);
    showHint("点击页面中的验证码图片开始识别 · Esc 取消", { sticky: true });
    document.addEventListener("mousemove", onPickMove, true);
    document.addEventListener("click", onPickClick, true);
    document.addEventListener("mousedown", onPickMouseDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("scroll", onPickScroll, true);
  }

  function stopPick() {
    if (!state.picking) return;
    state.picking = false;
    if (pickRaf) {
      cancelAnimationFrame(pickRaf);
      pickRaf = 0;
    }
    hoveredCandidate = null;
    setPickingCursor(false);
    if (ui) {
      ui.fab.classList.remove("active");
      positionHighlight(null);
    }
    hideHint();
    document.removeEventListener("mousemove", onPickMove, true);
    document.removeEventListener("click", onPickClick, true);
    document.removeEventListener("mousedown", onPickMouseDown, true);
    document.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("scroll", onPickScroll, true);
    scheduleAutoScan(600);
  }

  function friendlyError(err) {
    const msg = (err && err.message) || String(err || "未知错误");
    if (/SecurityError|tainted|insecure/i.test(msg)) {
      return "无法读取图片像素（可能受跨域限制）。可尝试右键图片选择「复制图片」，再用菜单「识别剪贴板图片」。";
    }
    return msg;
  }

  async function runRecognize(source, sw, sh, fillTarget) {
    showPreview(makePreviewDataUrl(source, sw, sh));
    state.fillTarget = fillTarget || null;
    setStatus("准备 OCR 模型…", null);
    const res = await recognizeCaptured(
      { source: source, width: sw, height: sh },
      getSiteProfile(),
      function (st) {
        if (!ui) return;
        setStatus(st.text || "加载中…", typeof st.percent === "number" ? st.percent : null);
      }
    );
    state.lastText = res.text;
    showResult({ text: res.text, score: res.score, ms: Math.round(res.ms), note: res.note });
  }

  async function runOcrCandidate(cand, preferred) {
    if (state.busy) {
      showHint("正在识别中，请稍候", { ms: 1600 });
      return;
    }
    if (!ensureUI()) return;
    state.busy = true;
    state.lastText = "";
    state.fillTarget = null;
    openPanel();
    resetPanel();
    setStatus("正在读取图片…", null);
    let captured = null;
    try {
      captured = await captureCandidate(cand);
      const fillTarget = findFillTarget(cand.el, preferred);
      await runRecognize(captured.source, captured.width, captured.height, fillTarget);
    } catch (e) {
      showError(friendlyError(e));
    } finally {
      if (captured && captured.release) {
        try {
          captured.release();
        } catch (e) {
          /* 忽略 */
        }
      }
      state.busy = false;
      scheduleAutoScan(900);
    }
  }

  async function runOcrBlob(blob, preferred) {
    if (!blob || (blob.type && !/^image\//i.test(blob.type))) {
      showHint("不是有效的图片文件", { ms: 2000 });
      return;
    }
    if (state.busy) {
      showHint("正在识别中，请稍候", { ms: 1600 });
      return;
    }
    if (!ensureUI()) return;
    state.busy = true;
    state.lastText = "";
    state.fillTarget = null;
    openPanel();
    resetPanel();
    setStatus("正在读取图片…", null);
    let loaded = null;
    try {
      loaded = await loadImageFromBlob(blob);
      const fillTarget = findFillTarget(null, preferred);
      await runRecognize(loaded.source, loaded.width, loaded.height, fillTarget);
    } catch (e) {
      showError(friendlyError(e));
    } finally {
      if (loaded && loaded.release) {
        try {
          loaded.release();
        } catch (e) {
          /* 忽略 */
        }
      }
      state.busy = false;
      scheduleAutoScan(900);
    }
  }

  async function readClipboardImage() {
    ensureUI();
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.read !== "function") {
        throw new Error("当前浏览器不支持读取剪贴板图片");
      }
      const items = await navigator.clipboard.read();
      for (let i = 0; i < items.length; i++) {
        const types = items[i].types || [];
        for (let j = 0; j < types.length; j++) {
          if (/^image\//i.test(types[j])) {
            const blob = await items[i].getType(types[j]);
            runOcrBlob(blob, state.lastEditable);
            return;
          }
        }
      }
      showHint("剪贴板中没有图片", { ms: 2200 });
    } catch (e) {
      const msg = (e && e.message) || String(e || "");
      showHint("读取剪贴板失败：" + msg + "（可直接把图片拖到 OCR 按钮上）", { ms: 3200 });
    }
  }

  function openFilePicker() {
    if (!ensureUI()) return;
    try {
      ui.fileInput.value = "";
      ui.fileInput.click();
    } catch (e) {
      showHint("无法打开文件选择器", { ms: 2000 });
    }
  }

  function bindUI() {
    const fab = ui.fab;
    let drag = null;

    fab.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      const r = fab.getBoundingClientRect();
      drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, origLeft: r.left, origTop: r.top, moved: false };
      try {
        fab.setPointerCapture(e.pointerId);
      } catch (err) {
        /* 忽略 */
      }
    });
    fab.addEventListener("pointermove", function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
      drag.moved = true;
      fab.classList.add("dragging");
      applyFabPos({ left: drag.origLeft + dx, top: drag.origTop + dy });
    });
    function endDrag(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      const moved = drag.moved;
      drag = null;
      fab.classList.remove("dragging");
      try {
        fab.releasePointerCapture(e.pointerId);
      } catch (err) {
        /* 忽略 */
      }
      if (moved) {
        const r = fab.getBoundingClientRect();
        const pos = applyFabPos({ left: r.left, top: r.top });
        store.set(KEY_POS, pos);
        suppressClick = true;
        setTimeout(function () {
          suppressClick = false;
        }, 350);
      }
    }
    fab.addEventListener("pointerup", endDrag);
    fab.addEventListener("pointercancel", endDrag);
    fab.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (suppressClick) return;
      if (state.picking) stopPick();
      else startPick();
    });
    fab.addEventListener("dragover", function (e) {
      e.preventDefault();
      e.stopPropagation();
      fab.classList.add("dropping");
    });
    fab.addEventListener("dragleave", function () {
      fab.classList.remove("dropping");
    });
    fab.addEventListener("drop", function (e) {
      e.preventDefault();
      e.stopPropagation();
      fab.classList.remove("dropping");
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) runOcrBlob(f, state.lastEditable);
    });
    fab.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      e.stopPropagation();
      openFilePicker();
    });

    ui.closeBtn.addEventListener("click", function () {
      closePanel();
    });
    ui.uploadBtn.addEventListener("click", function () {
      openFilePicker();
    });
    ui.autoBtn.addEventListener("click", function () {
      setAutoEnabled(!autoEnabled);
    });
    ui.fileInput.addEventListener("change", function () {
      const f = ui.fileInput.files && ui.fileInput.files[0];
      if (f) runOcrBlob(f, state.lastEditable);
    });

    ui.copyBtn.addEventListener("click", async function () {
      const text = state.lastText || "";
      const ok = await copyText(text);
      ui.copyBtn.textContent = ok ? "已复制 ✓" : "复制失败";
      ui.copyBtn.classList.toggle("success", ok);
      setTimeout(function () {
        if (!ui) return;
        ui.copyBtn.textContent = "复制";
        ui.copyBtn.classList.remove("success");
      }, 1600);
    });
    ui.fillBtn.addEventListener("click", function () {
      const target = state.fillTarget;
      if (!target || !target.isConnected) return;
      if (!state.lastText) return;
      const ok = fillEditable(target, state.lastText);
      if (ok) {
        ui.fillBtn.textContent = "已填入 ✓";
        ui.fillBtn.classList.add("success");
        setTimeout(function () {
          if (!ui) return;
          ui.fillBtn.textContent = "填入输入框";
          ui.fillBtn.classList.remove("success");
        }, 1600);
      } else {
        ui.fillBtn.textContent = "填入失败";
        setTimeout(function () {
          if (!ui) return;
          ui.fillBtn.textContent = "填入输入框";
        }, 1600);
      }
    });
    ui.result.addEventListener("focus", function () {
      try {
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(ui.result);
        sel.removeAllRanges();
        sel.addRange(range);
      } catch (e) {
        /* 忽略 */
      }
    });

    const saveProfileBtn = ui.root.querySelector('[data-act="saveProfile"]');
    const clearProfileBtn = ui.root.querySelector('[data-act="clearProfile"]');
    const applyProfileChange = function (p, message) {
      autoStates = new WeakMap();
      autoIdleScans = 0;
      autoRuns = 0;
      autoAttempts = 0;
      fillProfileForm(p);
      showHint(message, { ms: 2200 });
      if (autoEnabled) scheduleAutoScan(300);
    };
    if (saveProfileBtn) {
      saveProfileBtn.addEventListener("click", function () {
        applyProfileChange(saveSiteProfile(readProfileForm()), "已保存本站 OCR 配置");
      });
    }
    if (clearProfileBtn) {
      clearProfileBtn.addEventListener("click", function () {
        applyProfileChange(clearSiteProfile(), "已清除本站 OCR 配置");
      });
    }
  }

  function registerMenus() {
    if (typeof GM_registerMenuCommand !== "function") return;
    try {
      GM_registerMenuCommand("🔍 识别验证码（点选图片）", function () {
        ensureUI();
        startPick();
      });
      GM_registerMenuCommand("📋 识别剪贴板图片", function () {
        readClipboardImage();
      });
      GM_registerMenuCommand("🖼 选择图片文件识别", function () {
        openFilePicker();
      });
      GM_registerMenuCommand("🤖 切换自动检测并填充验证码", function () {
        setAutoEnabled(!autoEnabled);
      });
      GM_registerMenuCommand("👁 显示 / 隐藏 OCR 悬浮按钮", function () {
        toggleFab();
      });
      GM_registerMenuCommand("🧹 清除 OCR 模型缓存", function () {
        clearAssetCache();
        showHint("已清除本地 OCR 模型缓存，下次识别将重新下载", { ms: 2600 });
      });
    } catch (e) {
      /* 忽略菜单注册失败 */
    }
  }

  function registerSiteToggleMenu() {
    if (typeof GM_registerMenuCommand !== "function" || !currentHostKey()) return;
    const enabled = isSiteEnabled();
    try {
      GM_registerMenuCommand(
        enabled ? "⛔ 在当前网站关闭验证码 OCR" : "✅ 在当前网站启用验证码 OCR",
        function () {
          setCurrentSiteEnabled(!enabled);
          try {
            location.reload();
          } catch (e) {
            /* 忽略刷新失败 */
          }
        }
      );
    } catch (e) {
      /* 忽略菜单注册失败 */
    }
  }

  function init() {
    registerSiteToggleMenu();
    if (!isSiteEnabled()) return;
    autoEnabled = store.get(KEY_AUTO, true) !== false;
    loadSiteProfiles();
    registerMenus();
    document.addEventListener(
      "focusin",
      function (e) {
        const t = e.target;
        if (isEditableElement(t)) state.lastEditable = t;
      },
      true
    );
    function boot() {
      startAutoWatch();
      scheduleIdleUI();
    }
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot, { once: true });
    } else {
      boot();
    }
    window.addEventListener("resize", function () {
      if (ui && state.fabPos) applyFabPos(state.fabPos);
    });
  }

  if (typeof module === "object" && module.exports && typeof document === "undefined") {
    module.exports = {
      MODEL_URLS: MODEL_URLS,
      ORT_VERSION: ORT_VERSION,
      ORT_DIST: ORT_DIST,
      DICT: DICT,
      DICT_LEN: DICT_LEN,
      REC_HEIGHT: REC_HEIGHT,
      REC_MIN_WIDTH: REC_MIN_WIDTH,
      REC_MAX_WIDTH: REC_MAX_WIDTH,
      AUTO_MIN_SCORE: AUTO_MIN_SCORE,
      CAPTCHA_ATTR_RE: CAPTCHA_ATTR_RE,
      CAPTCHA_LABEL_RE: CAPTCHA_LABEL_RE,
      captchaSizeLooksValid: captchaSizeLooksValid,
      scoreCaptchaCandidate: scoreCaptchaCandidate,
      computeInputShape: computeInputShape,
      buildInputTensorData: buildInputTensorData,
      decodeCtc: decodeCtc,
      parseBackgroundImageUrl: parseBackgroundImageUrl,
      CHARSET_PRESETS: CHARSET_PRESETS,
      FILTER_NAMES: FILTER_NAMES,
      normalizeSiteProfile: normalizeSiteProfile,
      profileDecodeOptions: profileDecodeOptions,
      normalizeEnabledSites: normalizeEnabledSites,
      siteRuleMatches: siteRuleMatches,
      evaluateArithmetic: evaluateArithmetic,
      applyFilterToRgba: applyFilterToRgba
    };
  } else {
    init();
  }
})();
