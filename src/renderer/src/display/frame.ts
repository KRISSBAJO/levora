export type Frame={title:string;index:number;bar:number;bars:number;chart:string;labels:string[];chord:string;bpm:number;next:string;beat:number;meter:number;lengths?:number[];beatRate?:number;/** The band has stopped and a pad is held: a time to pray, not to read. */waiting?:boolean}
export type ScreenData={text:string;blank:boolean;top?:string;bottom?:string;chord?:string;look?:import('./looks').Look;credit?:string;opening?:import('./opening').OpeningData}
export const lyrics:Record<string,string[]>={
  'Amazing Grace':[
    '@2.3 Amazing grace! How sweet the sound',
    '@1.1 Amazing grace! How sweet the sound\n@4.3 That saved a wretch like me!\n@8.3 I once was lost, but now am found;\n@12.3 Was blind, but now I see.\n@16.3 \'Twas grace that taught my heart to fear,',
    '@1.1 \'Twas grace that taught my heart to fear,\n@4.3 And grace my fears relieved;\n@8.3 How precious did that grace appear\n@12.3 The hour I first believed!\n@16.3 Through many dangers, toils and snares,',
    '@1.1 Through many dangers, toils and snares,\n@4.3 I have already come;\n@8.3 \'Tis grace hath brought me safe thus far,\n@12.3 And grace will lead me home.',
    'Amen'],
  'Praise, My Soul, the King of Heaven':['',
    '@1.1 Praise, my soul, the King of heaven;\nTo his feet thy tribute bring;\n@10.1 Ransomed, healed, restored, forgiven,\nWho like thee His praise should sing?\n@18.1 Praise Him! Praise Him! Praise Him! Praise Him!\nPraise the everlasting King.',
    '@1.1 Praise Him for His grace and favor\nTo our fathers, in distress;\n@10.1 Praise Him still the same forever,\nSlow to chide and swift to bless.\n@18.1 Praise Him! Praise Him! Praise Him! Praise Him!\nGlorious in His faithfulness.',
    '@1.1 Father-like He tends and spares us;\nWell our feeble frame He knows;\n@10.1 In His hands He gently bears us,\nRescues us from all our foes.\n@18.1 Praise Him! Praise Him! Praise Him! Praise Him!\nWidely as His mercy flows.',
    '@1.1 Angels help us to adore Him;\nYe behold Him face to face;\n@10.1 Sun and moon, bow down before Him;\nDwellers all in time and space;\n@18.1 Praise Him! Praise Him! Praise Him! Praise Him!\nPraise with us the God of grace.','Amen'],
  'Away in a Manger':['',
    'Away in a manger, no crib for a bed,\nThe little Lord Jesus laid down His sweet head.\nThe stars in the bright sky looked down where He lay,\nThe little Lord Jesus asleep on the hay.',
    'The cattle are lowing, the Baby awakes,\nBut little Lord Jesus, no crying He makes.\nI love Thee, Lord Jesus, look down from the sky,\nAnd stay by my cradle till morning is nigh.',
    'Be near me, Lord Jesus, I ask Thee to stay\nClose by me forever, and love me, I pray.\nBless all the dear children in Thy tender care,\nAnd fit us for heaven to live with Thee there.',''],
  'The First Noel':['',
    'The first Noel the angel did say\nWas to certain poor shepherds in fields as they lay,\nIn fields where they lay keeping their sheep,\nOn a cold winter’s night that was so deep.',
    'Noel, Noel, Noel, Noel,\nBorn is the King of Israel!',
    'They looked up and saw a star\nShining in the east beyond them far,\nAnd to the earth it gave great light,\nAnd so it continued both day and night.',
    'Noel, Noel, Noel, Noel,\nBorn is the King of Israel!',''],
  'O Come, All Ye Faithful':['',
    'O come, all ye faithful, joyful and triumphant,\nO come ye, O come ye to Bethlehem.\nCome and behold Him,\nBorn the King of angels.',
    'O come, let us adore Him,\nO come, let us adore Him,\nO come, let us adore Him,\nChrist the Lord!',
    'Sing, choirs of angels, sing in exultation,\nSing, all ye citizens of heaven above!\nGlory to God,\nGlory in the highest!',
    'O come, let us adore Him,\nO come, let us adore Him,\nO come, let us adore Him,\nChrist the Lord!',''],
  'Silent Night':['',
    'Silent night, holy night!\nAll is calm, all is bright\nRound yon virgin mother and child\nHoly infant so tender and mild\nSleep in heavenly peace\nSleep in heavenly peace',
    'Silent night, holy night!\nShepherds quake at the sight\nGlories stream from heaven afar\nHeavenly hosts sing Alleluia!\nChrist the Savior is born\nChrist the Savior is born',
    'Silent night, holy night!\nSon of God, love’s pure light\nRadiant beams from Thy holy face\nWith the dawn of redeeming grace\nJesus, Lord, at Thy birth\nJesus, Lord, at Thy birth','Amen'],
  'Joy to the World':['',
    'Joy to the world! The Lord is come\nLet earth receive her King\nLet every heart prepare Him room\nAnd heaven and nature sing\nAnd heaven and nature sing\nAnd heaven, and heaven and nature sing',
    'Joy to the world! The Savior reigns\nLet men their songs employ\nWhile fields and floods, rocks, hills and plains\nRepeat the sounding joy\nRepeat the sounding joy\nRepeat, repeat the sounding joy','',
    'He rules the world with truth and grace\nAnd makes the nations prove\nThe glories of His righteousness\nAnd wonders of His love\nAnd wonders of His love\nAnd wonders, wonders of His love','And wonders of His love']
}
export function page(text:string,bar:number,bars:number){
  const lines=text.split('\n').map(s=>s.trim()).filter(Boolean)
  const pages=Math.ceil(lines.length/2)
  const start=2*Math.max(0,Math.min(pages-1,Math.floor((bar-1)*pages/Math.max(1,bars))))
  return lines.slice(start,start+2).join('\n')
}
export function locate(sections:{bars:number}[],cursor:number){
  const total=sections.reduce((n,s)=>n+s.bars,0)
  let index=0,bar=cursor%Math.max(1,total)
  while(index<sections.length-1&&bar>=sections[index].bars)bar-=sections[index++].bars
  return {index,bar:bar+1}
}

export type Layout={choir:boolean;lyrics:boolean;section:boolean;chord:boolean;tempo:boolean;next:boolean;bars:boolean}
export const audience:Layout={choir:false,lyrics:true,section:false,chord:false,tempo:false,next:false,bars:false}
export const choir:Layout={choir:true,lyrics:true,section:true,chord:true,tempo:true,next:true,bars:true}
export function renderSlide(f:Frame,layout:Layout,text:string):ScreenData{
  if(!layout.choir)return {text,blank:false}
  return {
    text:layout.lyrics?text:'',blank:false,
    top:[layout.section?f.labels[f.index]:'',layout.tempo?f.bpm+' BPM':''].filter(Boolean).join('   /   '),
    chord:layout.chord?f.chord:'',
    bottom:[layout.bars?'Bar '+f.bar+' of '+f.bars+(f.beat?'   •   Beat '+f.beat+' / '+f.meter:''):'',
      layout.next?'Next   '+f.next:''].filter(Boolean).join('      /      ')
  }
}
