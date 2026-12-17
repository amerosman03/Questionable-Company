import {expect,test,type Page} from '@playwright/test'
import type {Game} from '../supabase/functions/_shared/model'
const state=(page:Page):Promise<Game>=>page.evaluate(()=>JSON.parse(localStorage.getItem('qc:practice:1')!).game)
const click=(page:Page,name:string)=>page.getByRole('button',{name,exact:true}).click({timeout:5000})
test('mobile menu, configuration, help and playable local lobby',async({page})=>{
 await page.goto('/')
 await expect(page.getByRole('heading',{name:'Questionable Company'})).toBeVisible()
 await click(page,'Create Expedition')
 await expect(page.getByText('Online play isn’t connected')).toBeVisible()
 await click(page,'Close')
 await click(page,'How to Play')
 await expect(page.getByText('Explorer’s code')).toBeAttached()
 await click(page,'Close')
 await click(page,'Demo Mode')
 await click(page,'Add explorer')
 await page.getByPlaceholder('Enter your name').fill('Jo')
 await click(page,'Save explorer')
 expect((await state(page)).players.at(-1)?.name).toBe('Jo')
 await click(page,'Remove Jo')
 await page.locator('.lengths button').last().click()
 await page.getByRole('switch').click()
 await page.locator('.pack input').check()
 expect((await state(page)).settings).toMatchObject({length:'Extended',brutal:false,packs:['campfire_v1']})
 await click(page,'Start Expedition')
 await click(page,'Inventory')
 await expect(page.getByText('Immunity',{exact:true})).toBeAttached()
 await click(page,'Close')
 await click(page,'Roll die')
 await click(page,'Keep roll')
 await click(page,'Pass')
 await click(page,'Pass')
 await page.waitForTimeout(2400)
 const g=await state(page)
 const t=await page.locator('.tile.here').boundingBox(),map=await page.locator('.map').boundingBox()
 expect(t!.y+t!.height/2).toBeGreaterThan(map!.y)
 expect(t!.y+t!.height/2).toBeLessThan(map!.y+map!.height)
 await page.reload()
 await click(page,'Demo Mode')
 await click(page,'Resume expedition')
 expect((await state(page)).turn).toBe(g.turn)
})
test('complete demo via touch-sized controls, including results, wheel and rematch',async({page})=>{
 const errors:string[]=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.goto('/')
 await click(page,'Settings')
 await page.getByRole('switch',{name:'Reduce motion'}).check()
 await click(page,'Done')
 await click(page,'Demo Mode')
 await click(page,'Start Expedition')
 let finished=false
 for(let i=0;i<600;i++){
  const g=await state(page)
  const action=async(name:string)=>click(page,name)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  switch(g.phase){
   case 'roll':await action('Roll die');break
   case 'reroll':await action('Re-roll');break
   case 'sabotage':await action('Sabotage');break
   case 'defend':case 'shield':await action('Immunity');break
   case 'fork':await page.locator('.forks button').last().click();break
   case 'talk':case 'result':await action('End turn');break
   case 'chain':await action(g.event?.more?'Next layer':'End turn');break
   case 'debate':await action('Vote again');break
   case 'trap':await action('Resolve trap');break
   case 'won':
    await action('Spin the wheel')
    if((await state(page)).prize===undefined)await page.locator('.prizePick button').first().click()
    await expect(page.getByText(/Anyone may pass/)).toBeVisible()
    await action('Play again')
    expect((await state(page)).turn).toBe(1)
    finished=true;break
   default:await page.locator('.answers button').first().click({timeout:5000})
  }
  if(finished)break
 }
 expect(finished).toBe(true)
 expect(errors).toEqual([])
})
test('desktop hero and six explorers fit',async({page})=>{
 await page.setViewportSize({width:1366,height:768})
 await page.goto('/')
 await expect(page.locator('.brand img')).toHaveJSProperty('complete',true)
 await click(page,'Demo Mode')
 for(const name of ['Jean','Jack','Mika']){
  await click(page,'Add explorer')
  await page.getByPlaceholder('Enter your name').fill(name)
  await click(page,'Save explorer')
 }
 await click(page,'Start Expedition')
 await expect(page.locator('.party button')).toHaveCount(6)
 await expect(page.locator('.pawn')).toHaveCount(6)
})
