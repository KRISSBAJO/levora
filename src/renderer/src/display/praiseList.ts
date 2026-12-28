export const groups=['Fast highlife','Woro','Thanksgiving','Victory']
const links:Record<number,string>={
1:'sifalyrics.com/henrisoul-gabriel-eziashi-this-kind-god-oh-lyrics',
2:'sifalyrics.com/mercy-chinwo-give-me-chance-lyrics',
3:'sifalyrics.com/bernice-ansah-who-has-the-final-say-lyrics',
4:'gospellyricsng.com/hot-african-praise-uche-favour/',
7:'www.nigerianpraises.com/2013/07/21/awesome-god-mighty-god/',
8:'guitarlina.wordpress.com/2015/02/21/everybody-testify-you-are-good-artist-unknown/',
10:'gmnetsite.wordpress.com/2016/09/19/higher-lara-george/',
12:'gospellyricsng.com/na-you-dey-reign-mercy-chinwo/',
13:'www.nigerianpraises.com/2014/10/26/when-jesus-says-yes/',
19:'gospellyricsng.com/miracle-papa-joe-praize/',
20:'www.nigerianpraises.com/2015/11/21/what-a-marvelous-god-by-chinyere-udoma/',
23:'ghospelyrics.wordpress.com/2014/08/17/unto-the-lord-be-the-glory-3/',
25:'www.nigerianpraises.com/2014/10/02/all-the-glory-must-be-to-the-lord/',
26:'www.nigerianpraises.com/2022/01/03/thank-you-for-fighting-my-battles-for-me-by-gbenga-akinfenwa-lyrics/',
31:'zionlyrics.com/song/deborah-lukalu-he-is-able-medley-lyrics',
32:'waytochurch.com/lyrics/song/5206/HE%27S-CHANGING-ME',
34:'www.ceenaija.com/mr-m-revelation-good-news/',
35:'gospelhotspot.net/lyrics-dunsin-oyekan-hallelujah/'
}
export const praiseTitles=[
'This Kind God O','Give Me Chance O','Who Has the Final Say?','Everybody Praise the Lord',
'I Will Lift Up Jesus Higher','Higher Higher, Lift Jesus Higher','Awesome God, Mighty God',
'Everybody Testify','Hosanna in the Highest','He Has Lifted Me Higher',
'I Call You Jehovah','I Serve a Living God','When Jesus Says Yes','Jehovah Jireh','Marvellous God',
'I Am Going Higher','We Are Going Higher','You Are Marvellous','I Serve a God Who Is Powerful','What a Marvellous God',
'See What the Lord Has Done','Rejoice, Rejoice','Unto the Lord Be the Glory','Lord, You Are So Good',
'All the Glory Must Be to the Lord','Thank You for Fighting My Battles','You Alone Deserve the Glory',
'I Will Celebrate My God','All My Praise I Give You Baba','O Lord, We Praise You',
'I Can See Everything Turning Around','From Glory to Glory',"It's the Dawning of a New Day",
'My Joy Is Full',"Hallelujah, That's What My Song Will Be",'The Church Is Marching On',
"I Am on the Lord's Side",'I Have a Living Hope','I Hear the Sound','When I Remember His Covenant'
].map((title,i)=>({title,id:i+1,group:groups[Math.floor(i/10)],url:links[i+1]?'https://'+links[i+1]:undefined}))

export type Book=Record<number,string>
export function parsePraise(text:string):Book{
  const book:Book={}
  let id=0
  for(const line of text.split(/\r?\n/)){
    const match=line.trim().match(/^\[(\d+)\]$/)
    if(match){
      id=Number(match[1])
      if(!praiseTitles[id-1]||id in book)throw Error('Unknown or repeated song number '+id)
      book[id]=''
    }else if(id)book[id]+=line+'\n'
    else if(line.trim())throw Error('Start with a song number in brackets on its own line.')
  }
  for(const [n,s] of Object.entries(book)){
    if(!s.trim())throw Error('Missing lyrics for song '+n)
    book[+n]=s.trim()
  }
  return book
}

export const praiseStorage='levora.praise.words.v1'
export function savedPraise():Book{
  try{
    const data=JSON.parse(localStorage.getItem(praiseStorage)??'{}')
    if(data&&typeof data==='object'&&Object.values(data).every(v=>typeof v==='string'))return data
  }catch{/* Storage unavailable */}
  return {}
}
