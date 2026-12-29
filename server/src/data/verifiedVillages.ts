import { villageFormSchema } from '../validators/admin.js';
import { provenanceSchema, type ProvenanceInput } from '../validators/provenance.js';

export const VERIFIED_VILLAGE_DATA_DATE = '2026-11-22';

const source = (
  publisher: string,
  title: string,
  url: string,
  materialRef: string,
  publishedOn: string | null,
) => ({
  publisher,
  title,
  url,
  materialRef,
  publishedOn,
  collectedOn: VERIFIED_VILLAGE_DATA_DATE,
});

function field(
  fieldPath: string,
  status: 'verified' | 'unverified',
  sourceIndexes: number[],
  note: string,
) {
  return {
    fieldPath,
    verificationStatus: status,
    verifiedOn: status === 'verified' ? VERIFIED_VILLAGE_DATA_DATE : null,
    sourceIndexes,
    reviewStatus: 'pending' as const,
    reviewedOn: null,
    updatedOn: VERIFIED_VILLAGE_DATA_DATE,
    note,
  };
}

const sourceConfirmed = (indexes: number[], note: string) => ({
  ...field('name', 'verified', indexes, note),
});

const seeds = [
  {
    identityKey: 'zhejiang-huzhou-anji-tianhuangping-yucun',
    name: '余村',
    subtitle: '矿山修复 · 生态旅游',
    address: '浙江省湖州市安吉县天荒坪镇余村',
    introduction:
      '余村位于浙江省湖州市安吉县天荒坪镇。农业农村部公开报道介绍了当地矿山修复、矿山遗址公园、绿道与湿地建设，以及生态旅游和农业体验发展。报道中的生态指标缺少监测方法和原始数据，不作为本项目生态评分。',
    sources: [
      source(
        '农业农村部发展规划司',
        '浙江安吉余村：坚持生态全域赋能 全力打造绿色发展示范样板',
        'https://jhs.moa.gov.cn/lsfz/202607/t20260722_6485992.htm',
        '页面发布日期：2026-07-22；核对行政归属、生态修复与旅游发展公开报道。生态统计口径不作为评分输入。',
        '2026-07-22',
      ),
      source(
        '国家林业和草原局网站（转载人民日报）',
        '浙江省安吉县天荒坪镇余村——幸福就在绿水青山间',
        'https://www.forestry.gov.cn/c/www/ggzyxx/512196.jhtml',
        '页面发布日期：2023-06-08；核对余村行政归属及生态转型背景。',
        '2023-06-08',
      ),
    ],
    fieldEvidence: [
      sourceConfirmed([0, 1], '公开来源明确记载的乡村名称。'),
      { ...field('address', 'verified', [0, 1], '公开来源明确记载的完整行政归属；未核实导航坐标。') },
      { ...field('subtitle', 'verified', [0], '仅概括来源中记载的矿山修复和生态旅游主题。') },
      { ...field('introduction', 'verified', [0, 1], '内容按公开报道归纳；生态报道值不作为实测指标或评分。') },
      { ...field('coordinates', 'unverified', [], '经纬度及坐标系未核实，保持空值。') },
      { ...field('averageCost', 'unverified', [], '费用未核实，保持空值，不代表免费。') },
      { ...field('cover', 'unverified', [], '未取得可用于项目展示的图片授权。') },
      { ...field('gallery', 'unverified', [], '未取得可用于项目展示的图片授权。') },
      { ...field('season', 'unverified', [], '适游季节未核实，保持空值。') },
      { ...field('openingHours', 'unverified', [], '当前开放时间未核实，保持空值。') },
      { ...field('tourismScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
      { ...field('transportScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
      { ...field('accommodationScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
    ],
    verificationNote:
      '仅确认来源对应的名称、行政归属和介绍字段；生态文章中的汇总描述缺少可复算的监测依据，不生成生态评分。图片、坐标、费用、季节和开放时间未核实。记录级审核仍待后台审核。',
  },
  {
    identityKey: 'zhejiang-huzhou-nanxun-hefu-digang',
    name: '荻港村',
    subtitle: '江南水乡 · 桑基鱼塘 · 鱼桑文化',
    address: '浙江省湖州市南浔区和孚镇荻港村',
    introduction:
      '荻港村位于浙江省湖州市南浔区和孚镇。政府公开资料记载了当地的水乡古村风貌、鱼桑文化及桑基鱼塘传统。历史活动记录不表示目前仍有固定活动或常态演出。',
    sources: [
      source(
        '湖州市人民政府',
        '齐心协力 扎实推进荻港新农村建设',
        'https://www.huzhou.gov.cn/art/2010/3/31/art_1229213673_54845354.html',
        '页面日期：2010-03-31；核对和孚镇荻港村及历史水乡、古村资料。页面存在访问超时记录，后续引用需复核。',
        '2010-03-31',
      ),
      source(
        '湖州市妇女联合会',
        '南浔区：第十届鱼文化节活动',
        'https://sfl.huzhou.gov.cn/fnfz/xczx/20190128/i1314898.html',
        '发布日期：2019-01-18；记录当年荻港渔庄鱼文化节与鱼桑、农耕等文化主题，不代表当前活动排期。',
        '2019-01-18',
      ),
    ],
    fieldEvidence: [
      sourceConfirmed([0, 1], '公开来源明确记载的乡村名称。'),
      { ...field('address', 'verified', [0, 1], '来源支持和孚镇荻港村；完整区划由阶段2A官方资料交叉核对。') },
      { ...field('subtitle', 'verified', [1], '仅概括历史公开活动所记载的水乡及鱼桑文化主题。') },
      { ...field('introduction', 'verified', [0, 1], '历史文化介绍可追溯；不作为当前活动和生态状况承诺。') },
      { ...field('coordinates', 'unverified', [], '经纬度及坐标系未核实，保持空值。') },
      { ...field('averageCost', 'unverified', [], '费用未核实，保持空值，不代表免费。') },
      { ...field('cover', 'unverified', [], '未取得可用于项目展示的图片授权。') },
      { ...field('gallery', 'unverified', [], '未取得可用于项目展示的图片授权。') },
      { ...field('season', 'unverified', [], '适游季节未核实，保持空值。') },
      { ...field('openingHours', 'unverified', [], '当前开放时间未核实，保持空值。') },
      { ...field('tourismScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
      { ...field('transportScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
      { ...field('accommodationScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
    ],
    verificationNote:
      '仅确认来源对应的名称、行政归属和历史文化介绍；2010年环境描述不代表当前生态状态，2019年鱼文化节不代表当前排期。图片、坐标、费用、季节和开放时间未核实。记录级审核仍待后台审核。',
  },
  {
    identityKey: 'zhejiang-hangzhou-tonglu-jiangnan-shenao',
    name: '深澳村',
    subtitle: '传统古村 · 古建筑 · 历史文化',
    address: '浙江省杭州市桐庐县江南镇深澳村',
    introduction:
      '深澳村位于浙江省杭州市桐庐县江南镇。桐庐县文化和广电旅游体育局推荐的公开资料介绍了深澳建筑群及传统村落保护。页面中的历史商户和景区信息不作为当前经营状态。',
    sources: [
      source(
        '杭州网专题（推荐单位：桐庐县文化和广电旅游体育局）',
        '积极践行“拥江发展”战略的示范案例——深澳建筑群',
        'https://z.hangzhou.com.cn/2020/rwwhql/content/content_7738827.htm',
        '发布日期：2020-05-21；核对桐庐县江南镇深澳村、深澳建筑群与历史保护资料。页面明确未经授权禁止复制或镜像。',
        '2020-05-21',
      ),
    ],
    fieldEvidence: [
      sourceConfirmed([0], '公开来源明确记载的乡村名称。'),
      { ...field('address', 'verified', [0], '来源明确记载桐庐县江南镇深澳村。') },
      { ...field('subtitle', 'verified', [0], '仅概括来源中的传统村落与建筑资料。') },
      { ...field('introduction', 'verified', [0], '历史保护介绍可追溯；不沿用其中商户/景区的当前状态。') },
      { ...field('coordinates', 'unverified', [], '经纬度及坐标系未核实，保持空值。') },
      { ...field('averageCost', 'unverified', [], '费用未核实，保持空值，不代表免费。') },
      { ...field('cover', 'unverified', [], '来源页面禁止未经授权复制；未取得图片授权。') },
      { ...field('gallery', 'unverified', [], '来源页面禁止未经授权复制；未取得图片授权。') },
      { ...field('season', 'unverified', [], '适游季节未核实，保持空值。') },
      { ...field('openingHours', 'unverified', [], '当前开放时间未核实，保持空值。') },
      { ...field('tourismScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
      { ...field('transportScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
      { ...field('accommodationScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
    ],
    verificationNote:
      '仅确认来源对应的名称、行政归属和文物/传统村落介绍；来源页面中的经营项目具有历史时点且明确受版权保护。图片、坐标、费用、季节和开放时间未核实。记录级审核仍待后台审核。',
  },
  {
    identityKey: 'zhejiang-jinhua-lanxi-zhuge-zhuge',
    name: '诸葛村',
    subtitle: '九宫八卦格局 · 传统建筑',
    address: '浙江省金华市兰溪市诸葛镇诸葛村',
    introduction:
      '诸葛村位于浙江省金华市兰溪市诸葛镇。公开资料介绍了以钟池为中心的九宫八卦村落格局、传统建筑及诸葛氏文化。历史建筑数量和教育基地开放时段不代表当前景区经营数据。',
    sources: [
      source(
        '中央纪委国家监委网站',
        '兰溪诸葛村',
        'https://www.ccdi.gov.cn/yaowenn/201506/t20150602_49147.html',
        '发布日期：2015-06-02；核对浙江省兰溪市诸葛镇及传统建筑/村落格局。',
        '2015-06-02',
      ),
      source(
        '兰溪市人民检察院（浙江检察）',
        '兰溪检察：为千年古村落筑牢“防火墙”',
        'https://www.zjjcy.gov.cn/art/2024/2/7/art_28_199953.html',
        '发布日期：2024-02-07；核对古建筑保护与九宫八卦格局。',
        '2024-02-07',
      ),
    ],
    fieldEvidence: [
      sourceConfirmed([0, 1], '公开来源明确记载的乡村名称。'),
      { ...field('address', 'verified', [0, 1], '公开来源支持兰溪市诸葛镇诸葛村；完整市级归属按阶段2A报告核对。') },
      { ...field('subtitle', 'verified', [0, 1], '仅概括公开来源记载的村落格局与传统建筑。') },
      { ...field('introduction', 'verified', [0, 1], '历史文化介绍可追溯；不将历史统计或基地时段作为当前运营数据。') },
      { ...field('coordinates', 'unverified', [], '经纬度及坐标系未核实，保持空值。') },
      { ...field('averageCost', 'unverified', [], '费用未核实，保持空值，不代表免费。') },
      { ...field('cover', 'unverified', [], '未取得可用于项目展示的图片授权。') },
      { ...field('gallery', 'unverified', [], '未取得可用于项目展示的图片授权。') },
      { ...field('season', 'unverified', [], '适游季节未核实，保持空值。') },
      { ...field('openingHours', 'unverified', [], '当前景区开放时间未核实，保持空值。') },
      { ...field('tourismScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
      { ...field('transportScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
      { ...field('accommodationScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
    ],
    verificationNote:
      '仅确认来源对应的名称、行政归属和古村文化介绍；教育基地开放时间不代表景区开放规则。图片、坐标、费用、季节和开放时间未核实。记录级审核仍待后台审核。',
  },
  {
    identityKey: 'zhejiang-huzhou-anji-lingfeng-dazhuyuan',
    name: '大竹园村',
    subtitle: '文化空间 · 乡村研学',
    address: '浙江省湖州市安吉县灵峰街道大竹园村',
    introduction:
      '大竹园村位于浙江省湖州市安吉县灵峰街道。安吉县政府2024年报道介绍了村内文化空间、艺术合作和研学等发展内容；其中规划或建设中的项目不视为已经开放，报道也不证明相关业态目前仍在营业。',
    sources: [
      source(
        '安吉县人民政府',
        '文化新地标！安吉这里越来越有看头',
        'https://www.anji.gov.cn/art/2024/12/6/art_1229211475_58932022.html',
        '发布日期：2024-12-06；核对灵峰街道大竹园村及当时文化空间/研学报道；本次重开页面超时，引用前应复核。',
        '2024-12-06',
      ),
      source(
        '安吉县政府办公室',
        '关于支持全域乡村运营的若干政策意见（试行）的政策解读',
        'https://www.anji.gov.cn/art/2023/7/6/art_1229711282_58919048.html',
        '发布日期：2023-07-06；公开资料列出灵峰街道大竹园村。',
        '2023-07-06',
      ),
    ],
    fieldEvidence: [
      sourceConfirmed([0, 1], '公开来源明确记载的乡村名称。'),
      { ...field('address', 'verified', [0, 1], '安吉县政府来源明确记载灵峰街道大竹园村。') },
      { ...field('subtitle', 'verified', [0], '仅概括2024年报道涉及的文化空间与研学主题。') },
      { ...field('introduction', 'verified', [0, 1], '仅作为有日期的公开报道摘要；不承诺当前开放/营业状态。') },
      { ...field('coordinates', 'unverified', [], '经纬度及坐标系未核实，保持空值。') },
      { ...field('averageCost', 'unverified', [], '费用未核实，保持空值，不代表免费。') },
      { ...field('cover', 'unverified', [], '未取得可用于项目展示的图片授权。') },
      { ...field('gallery', 'unverified', [], '未取得可用于项目展示的图片授权。') },
      { ...field('season', 'unverified', [], '适游季节未核实，保持空值。') },
      { ...field('openingHours', 'unverified', [], '当前开放时间未核实，保持空值。') },
      { ...field('tourismScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
      { ...field('transportScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
      { ...field('accommodationScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
    ],
    verificationNote:
      '仅确认来源对应的名称、行政归属和有日期的文化/研学报道；部分项目在报道中为规划或建设中。页面本次重新打开超时。图片、坐标、费用、季节和开放时间未核实。记录级审核仍待后台审核。',
  },
  {
    identityKey: 'zhejiang-lishui-songyang-sandu-yangjiatang',
    name: '杨家堂村',
    subtitle: '传统村落保护 · 乡村旅游',
    address: '浙江省丽水市松阳县三都乡杨家堂村',
    introduction:
      '杨家堂村位于浙江省丽水市松阳县三都乡。国家档案局公开资料将其作为传统村落保护与档案宣传对象。2025年旅游厕所改造项目公告只证明工程招标，不表示工程已经完工或设施当前开放。',
    sources: [
      source(
        '丽水市公共资源交易平台（招标人：松阳县三都乡人民政府）',
        '松阳县传统村落保护利用项目-松阳县第一批乡村旅游厕所改造提升项目（三都乡杨家堂村）',
        'https://dzjy.lssggzy.lishui.gov.cn/lsweb/jyxx/002001/002001003/20251124/4742aedf-3017-43ba-bc08-ff90b3613974.html',
        '信息时间：2025-11-24；核对三都乡杨家堂村及工程招标事实，不表示项目完工。',
        '2025-11-24',
      ),
      source(
        '国家档案局',
        '浙江拍摄《杨家堂：传统村落的“古韵新生”》',
        'https://www.saac.gov.cn/daj/c100206/202510/d421aba7856843f789504eb888921d1e.shtml',
        '发布日期：2025-10-14；核对浙江省松阳县三都乡杨家堂村与传统村落保护宣传。',
        '2025-10-14',
      ),
    ],
    fieldEvidence: [
      sourceConfirmed([0, 1], '公开来源明确记载的乡村名称。'),
      { ...field('address', 'verified', [0, 1], '来源明确记载浙江省松阳县三都乡杨家堂村；丽水市归属按阶段2A报告核对。') },
      { ...field('subtitle', 'verified', [0, 1], '仅概括传统村落保护和旅游工程来源。') },
      { ...field('introduction', 'verified', [0, 1], '仅归纳传统村落保护资料和工程公告；不表示设施开放。') },
      { ...field('coordinates', 'unverified', [], '经纬度及坐标系未核实，保持空值。') },
      { ...field('averageCost', 'unverified', [], '费用未核实，保持空值，不代表免费。') },
      { ...field('cover', 'unverified', [], '未取得可用于项目展示的图片授权。') },
      { ...field('gallery', 'unverified', [], '未取得可用于项目展示的图片授权。') },
      { ...field('season', 'unverified', [], '适游季节未核实，保持空值。') },
      { ...field('openingHours', 'unverified', [], '当前开放时间未核实，保持空值。') },
      { ...field('tourismScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
      { ...field('transportScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
      { ...field('accommodationScore', 'unverified', [], '无已核实评价，数据库旧结构仅允许待评价占位值。') },
    ],
    verificationNote:
      '仅确认来源支持的名称、行政归属、传统村落宣传和工程公告；工程中标不等于设施开放。历史业态简报不用于当前商户信息。图片、坐标、费用、季节和开放时间未核实。记录级审核仍待后台审核。',
  },
] as const;

function buildSeed(raw: (typeof seeds)[number]) {
  const form = villageFormSchema.parse({
    name: raw.name,
    subtitle: raw.subtitle,
    address: raw.address,
    introduction: raw.introduction,
    cover: '',
    gallery: [],
    longitude: null,
    latitude: null,
    averageCost: null,
    season: '',
    openingHours: '',
    tagIds: [],
    status: 'disabled',
  });
  const provenance: ProvenanceInput = provenanceSchema.parse({
    identityKey: raw.identityKey,
    kind: 'real',
    sources: raw.sources,
    verifiedOn: null,
    verificationNote: raw.verificationNote,
    coordinateSystem: 'unknown',
    coordinateNote: '经纬度及坐标系未核实，保持NULL。',
    imageType: 'unknown',
    imageCredit: '',
    imageLicense: '',
    priceNote: '平均费用、门票及商家消费信息未核实，保持NULL；不代表免费。',
    fieldEvidence: raw.fieldEvidence,
  });
  return { identityKey: raw.identityKey, form, provenance };
}

export const verifiedVillageSeeds = seeds.map(buildSeed);

export type VerifiedVillageSeed = (typeof verifiedVillageSeeds)[number];
