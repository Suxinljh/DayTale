package top.luckysuxin.daytale.core.support

/**
 * A nickname for accounts that never chose one.
 *
 * Sign-up here is "first code wins" (`AuthService`), and the OTP flow sends no
 * name, so every account created in the app arrives with `name = null`. Showing
 * the email's local part meant the settings card read like an inbox; this builds
 * a name out of the word library instead.
 *
 * The pick is seeded by the account id, not by the clock: the same account gets
 * the same nickname on every launch and every device, which is what makes it
 * read as a name rather than as a bug. Words are combined on the library's own
 * matrix, so a flavour never lands on an object ("焦糖灯塔").
 */
object Nickname {

    /** `adjective + noun + optional status`, e.g. 薄荷水獭、圆滚滚北极熊在摸鱼. */
    fun of(accountId: String): String {
        val random = Draw(accountId)
        val noun = nouns[random.next(nouns.size)]
        val head = if (random.next(10) < 6) {
            val matching = adj2.filter { it.category in wrappersFor(noun.category) }
            val pool = matching.ifEmpty { adj1 }
            pool[random.next(pool.size)]
        } else {
            // A size word only makes sense in front of something with a body:
            // "圆滚滚北极熊" reads, "矮矮梦" does not.
            val pool = if (noun.category in SHAPED_NOUNS) adj1 else adj1Unshaped
            pool[random.next(pool.size)]
        }
        val base = head.text + noun.text
        val tail = if (noun.category in STATUS_NOUNS && random.next(10) < 2) {
            statuses[random.next(statuses.size)]
        } else {
            null
        }
        // Ten characters is the ceiling a settings row can show without ellipsis;
        // a status that would overflow is dropped rather than truncated.
        return if (tail == null || base.length + tail.length > 10) base else base + tail
    }

    private fun wrappersFor(nounCategory: String): Set<String> = when (nounCategory) {
        "animal", "food" -> setOf("flavor", "material", "color")
        "object" -> setOf("color", "material", "scene")
        "nature" -> setOf("color", "scene")
        "role", "abstract" -> setOf("scene")
        else -> emptySet()
    }

    /** Only animals, food and objects take a status ("在摸鱼", "请勿扰"). */
    private val STATUS_NOUNS = setOf("animal", "food", "object")

    /** Nouns a shape or size word can describe. */
    private val SHAPED_NOUNS = setOf("animal", "food", "object", "role")

    /**
     * A 64-bit FNV-1a seed stepped by a fixed LCG. `Random(seed)` would do, but a
     * hand-rolled draw keeps the sequence identical on every API level — a
     * nickname that changes with the platform's `Random` implementation is exactly
     * the instability this function exists to avoid.
     */
    private class Draw(seed: String) {
        private var state: Long = run {
            var hash = -0x340d631b7bdddcdbL // 14695981039346656037
            for (byte in seed.encodeToByteArray()) {
                hash = hash xor (byte.toLong() and 0xff)
                hash *= 0x100000001b3L
            }
            hash
        }

        fun next(bound: Int): Int {
            state = state * 6364136223846793005L + 1442695040888963407L
            return ((state ushr 33).toInt() and Int.MAX_VALUE) % bound
        }
    }

    private class Word(val text: String, val category: String = "")

    private fun list(vararg words: String) = words.map { Word(it) }

    private fun wordList(category: String, vararg words: String) =
        words.map { Word(it, category) }

    // adj1: personality / mood are the bulk; look is a garnish, because a size
    // word in front of everything gets long fast ("圆滚滚的焦糖兔子").

    private val personality = list(
        "软萌", "清醒", "温柔", "懒散", "认真", "慢热", "神秘", "靠谱", "乖巧", "元气",
        "高冷", "沙雕", "佛系", "社恐", "社牛", "傲娇", "呆萌", "优雅", "憨厚", "机灵",
        "迷糊", "暴躁", "安静", "活泼", "冷静", "黏人", "话痨", "低调", "挑剔", "好动",
        "笨拙", "体贴", "随性", "倔强", "贪吃", "爱睡", "好奇", "胆大", "胆小", "坦率",
        "腼腆", "开朗", "内向", "外向", "理智", "感性", "浪漫", "务实", "天真", "成熟",
        "幼稚", "稳重", "调皮", "懂事", "叛逆", "温顺", "敏捷", "慵懒", "勤快", "拖延",
        "随和", "毒舌", "暖心", "冷淡", "热情", "害羞", "大方", "慷慨", "节俭", "幽默",
        "严肃", "正经", "搞怪", "腹黑", "纯真", "狡猾", "聪明", "木讷", "迟钝", "敏感",
        "乐观", "悲观", "中二", "养生", "熬夜", "早起", "爱笑", "怕冷", "怕热", "嘴硬",
        "心软", "手巧", "路痴", "话少", "爱闹", "爱玩", "爱哭", "爱困", "爱宅", "爱浪",
    )

    private val mood = list(
        "发呆", "冒泡", "放空", "摸鱼", "摆烂", "躺平", "暴走", "在线", "离线", "隐身",
        "待机", "出走", "旅行", "迷路", "加班", "下班", "上学", "放学", "放假", "失眠",
        "早睡", "迟到", "赶路", "散步", "晒太阳", "看海", "听风", "数星星", "等雨",
        "追光", "拾荒", "收集", "观察", "思考", "犯困", "饥饿", "口渴", "开心", "难过",
        "小确幸", "小失落", "小得意", "有点困", "有点甜", "有点咸", "有点酸",
    )

    private val look = list(
        "圆滚滚", "胖乎乎", "瘦瘦", "矮矮", "高高", "软乎乎", "毛茸茸", "滑溜溜",
        "亮晶晶", "闪亮亮", "湿漉漉", "干巴巴", "蓬松松", "轻飘飘", "沉甸甸",
        "小巧", "迷你", "小小", "胖胖", "圆润", "清瘦", "结实", "毛绒", "光滑", "柔软",
        "暖烘烘", "凉丝丝", "香喷喷", "甜滋滋",
    )

    private val adj1 = personality + mood + look

    /** The same pool minus the shape words, for nouns without a body. */
    private val adj1Unshaped = personality + mood

    // adj2: each carries the noun categories it may sit in front of.

    private val flavor = wordList(
        "flavor","焦糖", "薄荷", "海盐", "芝士", "奶油", "可可", "抹茶", "草莓", "柠檬",
        "蜜桃", "山茶", "柚子", "椰奶", "香草", "玫瑰", "青提", "山楂", "黑糖", "椰蓉",
        "青柠", "葡萄", "栗子", "桂花", "松露", "蜂蜜", "苏打", "气泡", "奶香", "酒酿",
        "红糖", "豆乳", "燕麦", "黑芝麻", "白桃", "蓝莓", "树莓", "樱桃", "石榴", "芒果",
        "菠萝", "椰子", "杏仁", "榛子", "核桃", "香芋", "紫薯", "南瓜", "红豆", "绿豆",
        "莲子", "银耳", "枸杞", "陈皮", "话梅", "酸梅", "冰糖", "麦芽糖", "奶盖", "牛油",
        "黄油", "鲜奶", "淡奶油", "炼乳", "咖啡", "拿铁", "摩卡", "美式", "红茶", "绿茶",
        "乌龙", "茉莉", "白茶", "普洱", "栀子", "玉兰", "百合", "薰衣草", "洋甘菊",
        "迷迭香", "罗勒", "柠檬草", "蜜糖", "奶茶", "牛乳", "豆沙", "青梅", "白巧",
        "黑巧", "布丁", "果冻", "太妃", "香槟", "海苔", "芥末", "胡椒", "肉桂", "八角",
        "紫苏",
    )

    private val color = wordList(
        "color","奶白", "雾蓝", "暮色", "月光", "银河", "深海", "琥珀", "珊瑚", "雪白",
        "银灰", "天青", "黛蓝", "藕粉", "杏色", "鹅黄", "嫩绿", "烟灰", "墨黑", "墨绿",
        "藏青", "香槟", "米白", "象牙", "珍珠白", "樱花粉", "玫瑰金", "焦茶", "栗棕",
        "浅金", "浅蓝", "淡紫", "薄荷绿", "抹茶绿", "草绿", "松绿", "湖蓝", "海蓝",
        "天空蓝", "晚霞红", "枫叶红", "落日橙", "蜜橘", "柠檬黄", "奶油黄", "可可棕",
        "咖啡棕",
    )

    private val material = wordList(
        "material","丝绒", "亚麻", "羊绒", "羊毛", "针织", "毛线", "粗花呢", "灯芯绒",
        "牛仔", "皮革", "陶瓷", "玻璃", "水晶", "玛瑙", "珍珠", "贝壳", "木头", "竹编",
        "藤条", "纸浆", "棉花", "毛绒", "蕾丝", "缎面", "雪纺", "帆布", "棉麻", "磨砂",
        "亮片", "金属", "黄铜", "白银", "青铜", "鎏金", "雕花", "手作", "手工", "复古",
        "做旧",
    )

    private val scene = wordList(
        "scene","海风", "沙滩", "雪山", "森林", "苔藓", "雨水", "露水", "晨雾", "晚霞",
        "星光", "极光", "月白", "初雪", "薄雾", "微光", "黄昏", "黎明", "深夜", "午后",
        "清晨", "午夜", "周末", "春日", "夏日", "秋日", "冬日", "雨后", "晴天", "阴天",
        "风起", "云散", "潮汐", "浪花", "篝火", "炊烟", "灯火", "街角", "巷口", "屋顶",
        "窗边",
    )

    private val adj2 = flavor + color + material + scene

    // nouns

    private val animals = wordList(
        "animal","兔子", "小猫", "小狗", "企鹅", "狐狸", "水獭", "浣熊", "海豹", "鲸鱼",
        "松鼠", "小鹿", "乌鸦", "刺猬", "考拉", "熊猫", "羊驼", "仓鼠", "鸭子", "青蛙",
        "蜗牛", "蝴蝶", "蜜蜂", "蜻蜓", "瓢虫", "蜘蛛", "蚂蚁", "蜥蜴", "乌龟", "金鱼",
        "章鱼", "海豚", "鲨鱼", "海龟", "水母", "海星", "海马", "河马", "犀牛", "大象",
        "长颈鹿", "斑马", "狮子", "老虎", "豹子", "狼", "棕熊", "猴子", "猩猩", "树懒",
        "袋鼠", "绵羊", "奶牛", "小马", "小猪", "小鸡", "小鸭", "大鹅", "鸽子", "麻雀",
        "燕子", "喜鹊", "猫头鹰", "孔雀", "天鹅", "火烈鸟", "鹦鹉", "海鸥", "蝙蝠",
        "鼹鼠", "小貂", "狸猫", "小熊猫", "北极熊", "雪豹", "麋鹿", "驯鹿", "羚羊",
        "骆驼", "小驴", "龙猫", "豚鼠", "野兔", "穿山甲", "树袋熊", "小浣熊", "小刺猬",
    )

    private val foods = wordList(
        "food","布丁", "泡芙", "团子", "奶盖", "饭团", "面包", "饼干", "蛋糕", "蛋挞",
        "汤圆", "麻薯", "果冻", "汽水", "奶茶", "咖啡", "牛角包", "马卡龙", "甜甜圈",
        "可颂", "贝果", "司康", "松饼", "华夫饼", "舒芙蕾", "提拉米苏", "慕斯", "奶昔",
        "冰沙", "雪糕", "冰淇淋", "棒棒糖", "棉花糖", "巧克力", "牛轧糖", "太妃糖",
        "软糖", "果丹皮", "山楂片", "话梅", "蜜饯", "果脯", "薯片", "爆米花", "坚果",
        "瓜子", "核桃", "栗子", "花生", "杏仁", "腰果", "开心果", "葡萄干", "桂圆",
        "红枣", "饺子", "包子", "馒头", "花卷", "油条", "豆浆", "豆腐", "年糕", "粽子",
        "月饼", "绿豆糕", "桂花糕", "糖葫芦", "鸡蛋仔", "蛋卷", "曲奇", "吐司", "法棍",
        "汉堡", "披萨", "寿司", "拉面", "乌冬", "意面", "泡面", "关东煮", "章鱼烧",
        "煎饼", "奶冻", "双皮奶", "龟苓膏", "西米露", "芋圆", "仙草", "豆花", "刨冰",
    )

    private val natures = wordList(
        "nature","星星", "月亮", "太阳", "云朵", "彩虹", "闪电", "雨滴", "雪花", "露珠",
        "薄雾", "微风", "浪花", "潮汐", "贝壳", "海螺", "珍珠", "水晶", "琥珀", "玻璃球",
        "花瓣", "树叶", "藤蔓", "苔藓", "蘑菇", "仙人掌", "多肉", "种子", "果实", "树桩",
        "松果", "蒲公英", "四叶草", "向日葵", "薰衣草", "樱花", "枫叶", "小雪人",
        "极光", "银河", "流星", "星尘", "月牙", "云海", "晚霞", "晨曦",
    )

    private val objects = wordList(
        "object","灯塔", "风筝", "邮筒", "铃铛", "气球", "手电筒", "风铃", "纸飞机",
        "灯笼", "蜡烛", "火柴", "钥匙", "怀表", "沙漏", "地图", "指南针", "望远镜",
        "相机", "留声机", "唱片", "吉他", "口琴", "钢琴", "画笔", "颜料", "画布",
        "日记本", "书签", "信封", "邮票", "明信片", "钢笔", "铅笔", "橡皮", "尺子",
        "剪刀", "胶带", "回形针", "纽扣", "针线", "毛线球", "抱枕", "毯子", "围巾",
        "帽子", "手套", "袜子", "雨伞", "水杯", "茶壶", "咖啡杯", "盘子", "勺子", "叉子",
        "筷子", "花瓶", "盆栽", "木屋", "帐篷", "篝火", "吊床", "秋千", "木马", "积木",
        "拼图", "魔方", "陀螺", "弹珠", "风车", "书包", "便当盒", "保温杯", "闹钟",
        "台灯", "夜灯", "香薰", "肥皂泡", "糖纸", "小纸条", "纸船", "玻璃罐",
    )

    private val roles = wordList(
        "role","旅人", "邮差", "摆渡人", "守夜人", "观察员", "收藏家", "面包师", "园丁",
        "画家", "诗人", "歌手", "舞者", "小丑", "魔术师", "宇航员", "潜水员", "飞行员",
        "船长", "水手", "渔夫", "猎人", "牧羊人", "骑士", "公主", "王子", "巫师", "精灵",
        "独角兽", "美人鱼", "雪人", "稻草人", "木偶", "机器人", "小怪兽", "外星人",
        "守灯人", "摘星人", "赶路人", "拾光者", "造梦师", "修表匠", "卖花人", "书店老板",
    )

    private val abstracts = wordList(
        "abstract","梦", "秘密", "愿望", "约定", "故事", "童话", "回声", "影子", "晚安",
        "早安", "小确幸", "小情绪", "小愿望", "小秘密", "好天气", "坏心情", "慢时光",
        "白日梦", "小宇宙", "小星球", "时间", "远方", "归途", "来路", "旧时光",
    )

    private val nouns = animals + foods + natures + objects + roles + abstracts

    private val statuses = listOf(
        "在摸鱼", "想下班", "已上线", "观察中", "不加糖", "请勿扰", "出没中", "发呆中",
        "在旅行", "在充电", "在放空", "加载中", "待机中", "正在营业", "已打烊",
        "睡着了", "醒来了", "出门了", "到家了", "在等雨", "在看海", "在数星星",
    )
}
