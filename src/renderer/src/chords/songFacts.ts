/**
 * What a chord book leaves out: how songs that churches know are usually
 * played. Tempo and style only; a style gives the time signature.
 */
import type { StyleId } from '@shared/band/styles'

const LIST: Partial<Record<StyleId, string>> = {
  quiet: `All Who Are Thirsty 70|Break Our Hearts 66|Breathe 63|Draw Me Close 73|Eagles Wings 66|Emmanuel 70|Father I Adore You 74|Glorify Thy Name 72|Grace Flows Down 64|Holiness 68|Holy and Anointed One 67|I Love You Lord 72|I Stand in Awe 69|Isn't He 66|Jesus, Name Above All Names 74|Let my words be few 71|Lord, You Have My Heart 69|More Love, More Power 65|More Precious Than Silver 70|Oh Lord, You're Beautiful 64|We Bow Down 70|We Fall Down 68|When I Look Into Your Holiness 72|You Alone 76|Your Love is Extravagant 71|The Heart Of Worship 70`,
  ballad: `Above All 65|All Hail King Jesus 72|As The Deer 74|Be Exalted 70|Because He Lives 73|Before The Throne Of God Above 74|Change My Heart, Oh God 78|Come Let Us Worship And Bow Down 73|Create In Me A Clean Heart 71|El Shaddai 70|Give Thanks 75|God Will Make A Way 67|Holy You are Holy 72|Humble Thyself 74|I Believe In Jesus 78|I Exalt Thee 70|I Will Worship 80|I Worship You, Almighty God 72|In My Life Lord, Be Glorified 78|Knowing You 72|Make Me A Servant 74|Our God Reigns 74|Power of Your Love 70|Refiners Fire 70|Sanctuary 74|Seek Ye First 78|Thank You For Saving Me 73|Thank You Lord 78|The Potter's Hand 68|There Is A Redeemer 71|Thy Word 74|We Will Glorify 73|Where The Spirit Of The Lord Is 72|You Are My All In All 73|You Have Been Good 72`,
  modern: `Antiphonal Praise 80|Be Glorified 78|Better Is One Day 84|Cannons 74|Enough 77|Give Us Clean Hands 74|Good To Me 80|Here I Am To Worship 74|Hungry 71|I Am 76|I Can Only Imagine 80|I Could Sing Of Your Love Forever 88|I Give You My Heart 71|Jesus, Lover Of My Soul 78|Jesus Lover Of My Soul – 2 72|Light The Fire 78|Light The Fire Again 76|Meet With Me 82|Oh Our Lord And King 80|Once Again 73|One Pure And Holy Passion 74|One Thing Remains 73|Pour Out My Heart 76|Prince Of Peace 77|Step By Step 78|The Nails In Your Hands 74|We Are Hungry 72|We Will Seek You First 77|You Are God Alone 71|You Said 78|Your Love, O Lord 76|10,000 Reasons (Bless The Lord) 73`,
  anthem: `Agnus Dei 65|Awesome God 84|Blessed Be The Lord, God Almighty 78|Forever Reign 76|From The Inside Out 74|God Of This City 78|God Of Wonders 80|Holy Is The Lord 84|Hosanna (Hillsong) 74|How Great Is Our God 78|Jesus Messiah 82|King Eternal 76|Lord I Lift Your Name On High 88|Lord Most High 74|Lord Reign In Me 88|Majesty 76|Mighty To Save 74|Revelation Song 66|Salvation Belongs To Our God 76|Shout To The Lord 75|The Wonderful Cross 74|Worthy is the Lamb 70|You Are My King 72`,
  drive: `Battle Belongs To The Lord 116|Beautiful One 108|Blessed Be Your Name 118|Come, Now Is The Time To Worship 102|Days Of Elijah 112|Did You Feel The Mountains Tremble? 116|Everlasting God 110|Every Move I Make 126|Famous One 104|Forever 120|Hear Our Praises 104|Hosanna 106|How Can I Keep From Singing 122|In The Secret 122|Let Everything That Has Breath 118|Love The Lord Your God 106|Open The Eyes Of My Heart 108|Shine Jesus Shine 114|Trading My Sorrows 116|You're Grace Is Enough 120|Your Love Is Amazing 126`,
  gospel: `Ancient Of Days 106|Celebrate, Jesus, Celebrate 120|How Majestic Is Your Name 114|I Sing Praises To Your Name 84|I Will Call Upon The Lord 118|I'll Fly Away 116|Let The River Flow 92|My Life Is In You Lord 128|Praise Ye The Lord 112|Revelation 19 104|Victory In Jesus 108`,
  swing: `Are You Washed In The Blood 104|I Have Decided To Follow Jesus 96|Leaning On The Everlasting Arms 98|Nothing But The Blood Of Jesus 88|We Want To See Jesus Lifted High 104|At The Cross 96`,
  sway: `Great Is The Lord 58|He Is Exalted 60|He Lives 64|It Came Upon A Midnight Clear 56|O Holy Night 52|Old Rugged Cross (The) 54|Shout To The North 68|We Three Kings 56|What Child Is This? 54|Wonderful Merciful Savior 58`,
  waltz: `All Creatures Of Our God And King 112|Amazing Grace 84|Away In A Manger 92|Be Thou My Vision 100|Blessed Assurance 84|Come Thou Fount Of Every Blessing 100|Great Is Thy Faithfulness 84|Have Thine Own Way Lord 88|How Deep the Father's Love for Us 86|In Christ Alone 92|Jesus Paid It All 84|O For A Thousand Tongues To Sing 108|Silent Night 84|Take My Life And Let It Be 98|The First Noel 96|The Love of God 88|The Solid Rock 96|Turn Your Eyes Upon Jesus 84`,
  hymn: `Doxology 76|Fairest Lord Jesus 82|He Is Lord 72|Holy, Holy, Holy 86|How Great Thou Art 70|I Surrender All 78|It Is Well With My Soul 76|My Jesus I Love Thee 76|O Come O Come Emmanuel 78|O Little Town Of Bethlehem 84|Tis So Sweet 88|What A Friend We Have In Jesus 86`,
  march: `A Mighty Fortress 88|All Hail The Power Of Jesus Name 104|And Can It Be 106|Angels We Have Heard On High 112|Christ The Lord Is Risen Today 116|Crown Him With Many Crowns 100|Hark The Herald Angels Sing 108|I Stand Amazed 92|Joy To The World 112|Joyful, Joyful We Adore Thee 118|O Come, All Ye Faithful 102|We've A Story To Tell 110`
}
const keyOfTitle = (title: string): string => title.toLowerCase().replace(/\(chord book\)/, '').replace(/[^a-z0-9]+/g, '')
const FACTS = new Map(Object.entries(LIST).flatMap(([style, songs]) => songs.split('|').map((s) => {
  const [, title, bpm] = s.match(/^(.+) (\d+)$/)!
  return [keyOfTitle(title), { style: style as StyleId, bpm: Number(bpm) }] as const
})))

export interface SongFacts {
  style: StyleId
  bpm: number
}
/** How a song is usually played, or null for one Levora does not know. */
export const factsOf = (title: string): SongFacts | null => FACTS.get(keyOfTitle(title)) ?? null
