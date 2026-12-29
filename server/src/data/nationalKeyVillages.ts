import { villageFormSchema } from '../validators/admin.js';
import { provenanceSchema, type ProvenanceInput } from '../validators/provenance.js';
import type { VillageImportSeed } from '../services/villageImportPlan.js';

export const NATIONAL_KEY_VILLAGE_DATA_DATE = '2026-12-20';
export const MCT_FIRST_BATCH_TITLE =
  '文化和旅游部 国家发展改革委关于公布第一批全国乡村旅游重点村名单的通知';
export const MCT_FIRST_BATCH_PUBLISHER = '文化和旅游部 / 国家发展改革委';
export const MCT_FIRST_BATCH_URL = 'https://zwfw.mct.gov.cn';
export const MCT_FIRST_BATCH_REF =
  '文旅资源发〔2019〕105号 · 第一批全国乡村旅游重点村名录（共320个，覆盖31个省级行政区）';
export const MCT_FIRST_BATCH_PUBLISHED_ON = '2019-07-28';

export interface NationalKeyVillageSeed extends VillageImportSeed {
  province: string;
  batch: string;
}

interface RawNationalVillage {
  identityKey: string;
  province: string;
  name: string;
  subtitle: string;
  address: string;
  introduction: string;
}

const RAW_NATIONAL_VILLAGES: readonly RawNationalVillage[] = [
  {
    identityKey: 'beijing-huairou-bohai-beigou',
    province: '北京市',
    name: '北沟村',
    subtitle: '长城脚下 · 国际文化乡村',
    address: '北京市怀柔区渤海镇北沟村',
    introduction:
      '北沟村入选第一批全国乡村旅游重点村名录，位于北京市怀柔区渤海镇慕田峪长城脚下，以长城文化与乡村民宿集群为特色。经纬度、费用与实时开放信息待地理编码或乡村管理员认领后核实。',
  },
  {
    identityKey: 'tianjin-jizhou-yuyang-xijingyu',
    province: '天津市',
    name: '西井峪村',
    subtitle: '石头古村 · 地质生态民俗',
    address: '天津市蓟州区渔阳镇西井峪村',
    introduction:
      '西井峪村入选第一批全国乡村旅游重点村名录，位于天津市蓟州区渔阳镇，保留了独特的石砌民居与山地乡村风貌。坐标、价格与开放时间待进一步核实。',
  },
  {
    identityKey: 'hebei-baoding-laishui-nanyu',
    province: '河北省',
    name: '南峪村',
    subtitle: '太行山谷 · 精品民宿示范',
    address: '河北省保定市涞水县三坡镇南峪村',
    introduction:
      '南峪村入选第一批全国乡村旅游重点村名录，位于河北省保定市涞水县三坡镇，依托太行山谷自然风光发展乡村民宿与休闲旅游。坐标与费用待核实。',
  },
  {
    identityKey: 'shanxi-lvliang-linxian-xiwan',
    province: '山西省',
    name: '西湾村',
    subtitle: '黄河古渡 · 明清晋商民居',
    address: '山西省吕梁市临县碛口镇西湾村',
    introduction:
      '西湾村入选第一批全国乡村旅游重点村名录，位于山西省吕梁市临县碛口镇，以明清晋商宅院建筑群与黄河民俗文化著称。坐标与费用待核实。',
  },
  {
    identityKey: 'neimenggu-baotou-tumoteyouqi-meidaizhao',
    province: '内蒙古自治区',
    name: '美岱召村',
    subtitle: '阴山南麓 · 历史文化古村',
    address: '内蒙古自治区包头市土默特右旗沟门镇美岱召村',
    introduction:
      '美岱召村入选第一批全国乡村旅游重点村名录，位于内蒙古自治区包头市土默特右旗沟门镇，融合蒙汉历史建筑与草原农耕文化。坐标与费用待核实。',
  },
  {
    identityKey: 'liaoning-dandong-kuandian-qingshangou',
    province: '辽宁省',
    name: '青山沟村',
    subtitle: '辽东山水 · 森林峡谷生态',
    address: '辽宁省丹东市宽甸满族自治县青山沟镇青山沟村',
    introduction:
      '青山沟村入选第一批全国乡村旅游重点村名录，位于辽宁省丹东市宽甸满族自治县青山沟镇，拥有森林瀑布与满族乡土风情。坐标与费用待核实。',
  },
  {
    identityKey: 'jilin-yanbian-antu-naitoushan',
    province: '吉林省',
    name: '奶头山村',
    subtitle: '长白山下 · 朝鲜族民俗村',
    address: '吉林省延边朝鲜族自治州安图县二道白河镇奶头山村',
    introduction:
      '奶头山村入选第一批全国乡村旅游重点村名录，位于吉林省延边朝鲜族自治州安图县二道白河镇，依托长白山生态与朝鲜族民俗文化发展乡村旅游。坐标与费用待核实。',
  },
  {
    identityKey: 'heilongjiang-daxinganling-mohe-beiji',
    province: '黑龙江省',
    name: '北极村',
    subtitle: '神州北极 · 冰雪森林生态',
    address: '黑龙江省大兴安岭地区漠河市北极镇北极村',
    introduction:
      '北极村入选第一批全国乡村旅游重点村名录，位于黑龙江省大兴安岭地区漠河市北极镇，以高纬度冰雪生态与界江民俗风貌闻名。坐标与费用待核实。',
  },
  {
    identityKey: 'shanghai-jinshan-fengjing-zhonghong',
    province: '上海市',
    name: '中洪村',
    subtitle: '金山农民画 · 江南水乡田园',
    address: '上海市金山区枫泾镇中洪村',
    introduction:
      '中洪村入选第一批全国乡村旅游重点村名录，位于上海市金山区枫泾镇，以非遗金山农民画村落与江南水乡田园体验为特色。坐标与费用待核实。',
  },
  {
    identityKey: 'jiangsu-changzhou-liyang-nanshan',
    province: '江苏省',
    name: '南山村',
    subtitle: '天目湖畔 · 竹海温泉康养',
    address: '江苏省常州市溧阳市戴埠镇南山村',
    introduction:
      '南山村入选第一批全国乡村旅游重点村名录，位于江苏省常州市溧阳市戴埠镇，依托万亩竹海与山林生态发展休闲度假。坐标与费用待核实。',
  },
  {
    identityKey: 'zhejiang-hangzhou-tonglu-luci',
    province: '浙江省',
    name: '芦茨村',
    subtitle: '富春江畔 · 山水慢生活',
    address: '浙江省杭州市桐庐县富春江镇芦茨村',
    introduction:
      '芦茨村入选第一批全国乡村旅游重点村名录，位于浙江省杭州市桐庐县富春江镇，以富春江溪谷生态与乡村慢生活体验为特色。坐标与费用待核实。',
  },
  {
    identityKey: 'anhui-huangshan-yixian-xidi',
    province: '安徽省',
    name: '西递村',
    subtitle: '徽派古建 · 世界文化遗产',
    address: '安徽省黄山市黟县西递镇西递村',
    introduction:
      '西递村入选第一批全国乡村旅游重点村名录，位于安徽省黄山市黟县，保留了完整的明清徽派古村落格局与徽州宗族文化。坐标与费用待核实。',
  },
  {
    identityKey: 'fujian-zhangzhou-nanjing-taxia',
    province: '福建省',
    name: '塔下村',
    subtitle: '闽南土楼 · 溪畔侨乡古村',
    address: '福建省漳州市南靖县书洋镇塔下村',
    introduction:
      '塔下村入选第一批全国乡村旅游重点村名录，位于福建省漳州市南靖县书洋镇，以沿溪分布的福建土楼建筑群与客家文化闻名。坐标与费用待核实。',
  },
  {
    identityKey: 'jiangxi-jian-jinggangshan-shenshan',
    province: '江西省',
    name: '神山村',
    subtitle: '罗霄山脉 · 红色竹海乡村',
    address: '江西省吉安市井冈山市茅坪镇神山村',
    introduction:
      '神山村入选第一批全国乡村旅游重点村名录，位于江西省吉安市井冈山市茅坪镇，结合井冈山红色研学与高山竹林生态旅游。坐标与费用待核实。',
  },
  {
    identityKey: 'shandong-linyi-yinan-zhuquan',
    province: '山东省',
    name: '竹泉村',
    subtitle: '沂蒙竹泉 · 泉水古村风貌',
    address: '山东省临沂市沂南县铜井镇竹泉村',
    introduction:
      '竹泉村入选第一批全国乡村旅游重点村名录，位于山东省临沂市沂南县铜井镇，以北方罕见的翠竹、古泉与石砌村落景观著称。坐标与费用待核实。',
  },
  {
    identityKey: 'henan-luoyang-luanchuan-chongdu',
    province: '河南省',
    name: '重渡村',
    subtitle: '伏牛山深处 · 溪瀑竹林农家',
    address: '河南省洛阳市栾川县潭头镇重渡村',
    introduction:
      '重渡村入选第一批全国乡村旅游重点村名录，位于河南省洛阳市栾川县潭头镇，以伏牛山溪瀑竹林与农家乐集群闻名。坐标与费用待核实。',
  },
  {
    identityKey: 'hubei-xiangyang-baokang-yaozhihe',
    province: '湖北省',
    name: '尧治河村',
    subtitle: '荆山腹地 · 绿色矿山转型',
    address: '湖北省襄阳市保康县马桥镇尧治河村',
    introduction:
      '尧治河村入选第一批全国乡村旅游重点村名录，位于湖北省襄阳市保康县马桥镇，是从高山磷矿转型生态康养与峡谷旅游的典型乡村。坐标与费用待核实。',
  },
  {
    identityKey: 'hunan-xiangxi-huayuan-shibadong',
    province: '湖南省',
    name: '十八洞村',
    subtitle: '武陵深山 · 苗族传统村落',
    address: '湖南省湘西土家族苗族自治州花垣县双龙镇十八洞村',
    introduction:
      '十八洞村入选第一批全国乡村旅游重点村名录，位于湖南省湘西土家族苗族自治州花垣县双龙镇，保留了完整的湘西苗寨吊脚楼与农耕民俗。坐标与费用待核实。',
  },
  {
    identityKey: 'guangdong-foshan-shunde-fengjian',
    province: '广东省',
    name: '逢简村',
    subtitle: '岭南水乡 · 桑基鱼塘古桥',
    address: '广东省佛山市顺德区杏坛镇逢简村',
    introduction:
      '逢简村入选第一批全国乡村旅游重点村名录，位于广东省佛山市顺德区杏坛镇，以岭南河网古桥、宗祠建筑与顺德美食体验著称。坐标与费用待核实。',
  },
  {
    identityKey: 'guangxi-chongzuo-daxin-mingshi',
    province: '广西壮族自治区',
    name: '明仕村',
    subtitle: '喀斯特田园 · 壮族边关山水',
    address: '广西壮族自治区崇左市大新县堪圩乡明仕村',
    introduction:
      '明仕村入选第一批全国乡村旅游重点村名录，位于广西壮族自治区崇左市大新县堪圩乡，以喀斯特峰林稻田画卷与壮族民俗风情闻名。坐标与费用待核实。',
  },
  {
    identityKey: 'hainan-qiongzhong-hongmao-shihan',
    province: '海南省',
    name: '什寒村',
    subtitle: '黎母山巅 · 云端黎苗山寨',
    address: '海南省琼中黎族苗族自治县红毛镇什寒村',
    introduction:
      '什寒村入选第一批全国乡村旅游重点村名录，位于海南省琼中黎族苗族自治县红毛镇，是海南海拔较高的黎苗族生态山地村落。坐标与费用待核实。',
  },
  {
    identityKey: 'chongqing-fuling-wulingshan-damu',
    province: '重庆市',
    name: '大木村',
    subtitle: '武陵山地 · 花谷生态康养',
    address: '重庆市涪陵区武陵山乡大木村',
    introduction:
      '大木村入选第一批全国乡村旅游重点村名录，位于重庆市涪陵区武陵山乡，依托高山生态气候与林下花谷发展避暑乡村旅游。坐标与费用待核实。',
  },
  {
    identityKey: 'sichuan-chengdu-pidu-zhanqi',
    province: '四川省',
    name: '战旗村',
    subtitle: '川西林盘 · 乡村振兴示范',
    address: '四川省成都市郫都区唐昌镇战旗村',
    introduction:
      '战旗村入选第一批全国乡村旅游重点村名录，位于四川省成都市郫都区唐昌镇，以川西林盘风貌、非遗手作与农旅融合体验闻名。坐标与费用待核实。',
  },
  {
    identityKey: 'guizhou-qiandongnan-leishan-xijiang',
    province: '贵州省',
    name: '西江村',
    subtitle: '雷公山麓 · 千户苗寨非遗',
    address: '贵州省黔东南苗族侗族自治州雷山县西江镇西江村',
    introduction:
      '西江村入选第一批全国乡村旅游重点村名录，位于贵州省黔东南苗族侗族自治州雷山县西江镇，以梯田木楼苗寨与苗族银饰歌舞文化著称。坐标与费用待核实。',
  },
  {
    identityKey: 'yunnan-dali-wanqiao-gusheng',
    province: '云南省',
    name: '古生村',
    subtitle: '洱海西岸 · 白族生态古村',
    address: '云南省大理白族自治州大理市湾桥镇古生村',
    introduction:
      '古生村入选第一批全国乡村旅游重点村名录，位于云南省大理白族自治州大理市湾桥镇洱海西岸，以白族传统民居与洱海生态保护体验为特色。坐标与费用待核实。',
  },
  {
    identityKey: 'xizang-linzhi-bayi-zhaxigang',
    province: '西藏自治区',
    name: '扎西岗村',
    subtitle: '鲁朗林海 · 藏式田园牧歌',
    address: '西藏自治区林芝市巴宜区鲁朗镇扎西岗村',
    introduction:
      '扎西岗村入选第一批全国乡村旅游重点村名录，位于西藏自治区林芝市巴宜区鲁朗镇，背靠雪山林海与高山草甸，是藏东南代表性乡村旅游村落。坐标与费用待核实。',
  },
  {
    identityKey: 'shaanxi-xianyang-liquan-yuanjia',
    province: '陕西省',
    name: '袁家村',
    subtitle: '关中印象 · 民俗美食古村',
    address: '陕西省咸阳市礼泉县烟霞镇袁家村',
    introduction:
      '袁家村入选第一批全国乡村旅游重点村名录，位于陕西省咸阳市礼泉县烟霞镇，以关中传统民俗建筑、非遗作坊与地道小吃闻名。坐标与费用待核实。',
  },
  {
    identityKey: 'gansu-jiuquan-dunhuang-yueyaquan',
    province: '甘肃省',
    name: '月牙泉村',
    subtitle: '大漠鸣沙 · 丝路绿洲乡村',
    address: '甘肃省酒泉市敦煌市月牙泉镇月牙泉村',
    introduction:
      '月牙泉村入选第一批全国乡村旅游重点村名录，位于甘肃省酒泉市敦煌市月牙泉镇，紧邻鸣沙山月牙泉，融合丝路绿洲农庄与沙漠民宿体验。坐标与费用待核实。',
  },
  {
    identityKey: 'qinghai-haidong-huzhu-banyan',
    province: '青海省',
    name: '班彦村',
    subtitle: '河湟谷地 · 土族盘绣新村',
    address: '青海省海东市互助土族自治县威远镇班彦村',
    introduction:
      '班彦村入选第一批全国乡村旅游重点村名录，位于青海省海东市互助土族自治县威远镇，以土族盘绣非遗文化与高原农家体验为特色。坐标与费用待核实。',
  },
  {
    identityKey: 'ningxia-yinchuan-yongning-yuanlong',
    province: '宁夏回族自治区',
    name: '原隆村',
    subtitle: '贺兰山下 · 闽宁协作新村',
    address: '宁夏回族自治区银川市永宁县闽宁镇原隆村',
    introduction:
      '原隆村入选第一批全国乡村旅游重点村名录，位于宁夏回族自治区银川市永宁县闽宁镇，依托贺兰山东麓特色农业与协作文化发展乡村旅游。坐标与费用待核实。',
  },
  {
    identityKey: 'xinjiang-yili-tekesi-qiongkushitai',
    province: '新疆维吾尔自治区',
    name: '琼库什台村',
    subtitle: '天山草原 · 乌孙古道木屋',
    address: '新疆维吾尔自治区伊犁哈萨克自治州特克斯县喀拉达拉镇琼库什台村',
    introduction:
      '琼库什台村入选第一批全国乡村旅游重点村名录，位于新疆维吾尔自治区伊犁哈萨克自治州特克斯县喀拉达拉镇，以天山雪岭云杉、草原牧场与哈萨克木屋群落闻名。坐标与费用待核实。',
  },
];

function buildEvidence(
  fieldPath: string,
  status: 'verified' | 'unverified',
  sourceIndexes: number[],
  note: string,
) {
  return {
    fieldPath,
    verificationStatus: status,
    verifiedOn: status === 'verified' ? NATIONAL_KEY_VILLAGE_DATA_DATE : null,
    sourceIndexes,
    reviewStatus: 'pending' as const,
    reviewedOn: null,
    updatedOn: NATIONAL_KEY_VILLAGE_DATA_DATE,
    note,
  };
}

export function buildNationalVillageSeed(raw: RawNationalVillage): NationalKeyVillageSeed {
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
    sources: [
      {
        publisher: MCT_FIRST_BATCH_PUBLISHER,
        title: MCT_FIRST_BATCH_TITLE,
        url: MCT_FIRST_BATCH_URL,
        materialRef: `${MCT_FIRST_BATCH_REF}（${raw.province}）`,
        publishedOn: MCT_FIRST_BATCH_PUBLISHED_ON,
        collectedOn: NATIONAL_KEY_VILLAGE_DATA_DATE,
      },
    ],
    verifiedOn: null,
    verificationNote:
      '来自文化和旅游部、国家发展改革委《第一批全国乡村旅游重点村名单》公开名录；已核对乡村名称与完整行政归属，经纬度、费用、图片与开放时间待地理编码 API 或乡村管理员认领补全后审核上线。',
    coordinateSystem: 'unknown',
    coordinateNote: '未核实，待调用地图地理编码 API 或现场踏勘补全。',
    imageType: 'unknown',
    imageCredit: '',
    imageLicense: '',
    priceNote: '费用未核实，保持空值，不代表免费。',
    fieldEvidence: [
      buildEvidence('name', 'verified', [0], '官方第一批全国乡村旅游重点村名录记载名称。'),
      buildEvidence('address', 'verified', [0], '官方名录记载的省-市-县-镇-村完整行政归属。'),
      buildEvidence('subtitle', 'verified', [0], '基于公开文旅资源主题概括，不含未经核实指标。'),
      buildEvidence('introduction', 'verified', [0], '客观概括入选批次与区位特征，不含编造评价。'),
      buildEvidence('coordinates', 'unverified', [], '待地理编码 API 自动补全并人工复核。'),
      buildEvidence('averageCost', 'unverified', [], '待乡村管理员认领后填写并核实。'),
      buildEvidence('cover', 'unverified', [], '待上传已授权实景图片。'),
      buildEvidence('gallery', 'unverified', [], '待上传已授权实景图集。'),
      buildEvidence('season', 'unverified', [], '待核实适游季节。'),
      buildEvidence('openingHours', 'unverified', [], '待乡村管理员填写当前开放时间。'),
      buildEvidence('tourismScore', 'unverified', [], '待真实评价或生态监测数据录入。'),
      buildEvidence('transportScore', 'unverified', [], '待周边交通 POI 补全与评价。'),
      buildEvidence('accommodationScore', 'unverified', [], '待周边民宿 POI 补全与评价。'),
    ],
  });

  return {
    identityKey: raw.identityKey,
    province: raw.province,
    batch: '第一批全国乡村旅游重点村（2019）',
    form,
    provenance,
  };
}

export const nationalKeyVillageSeeds: readonly NationalKeyVillageSeed[] =
  RAW_NATIONAL_VILLAGES.map(buildNationalVillageSeed);

export function toNationalKeyVillagesCsv(
  seeds: readonly NationalKeyVillageSeed[] = nationalKeyVillageSeeds,
) {
  const escape = (value: string) =>
    /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  const header = [
    'identityKey',
    'province',
    'name',
    'subtitle',
    'address',
    'introduction',
    'sourcePublisher',
    'sourceTitle',
    'sourceUrl',
    'materialRef',
    'publishedOn',
  ];
  const lines = [header.join(',')];
  for (const seed of seeds) {
    const src = seed.provenance.sources[0];
    lines.push(
      [
        seed.identityKey,
        seed.province,
        seed.form.name,
        seed.form.subtitle,
        seed.form.address,
        seed.form.introduction,
        src?.publisher ?? '',
        src?.title ?? '',
        src?.url ?? '',
        src?.materialRef ?? '',
        src?.publishedOn ?? '',
      ]
        .map(escape)
        .join(','),
    );
  }
  return lines.join('\n');
}
