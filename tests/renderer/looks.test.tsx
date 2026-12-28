import {it,expect} from 'vitest'
import {render,fireEvent} from '@testing-library/react'
import {base,stills,motions,themed} from '../../src/renderer/src/display/looks'
import {Credits,creditLine,emptyCredit,csv} from '../../src/renderer/src/display/Credits'
import {Slide} from '../../src/renderer/src/display/Slide'

it('has 28 distinct backgrounds and restores contrast after paper',()=>{
  expect(new Set([...stills,...motions]).size).toBe(28)
  expect(themed(themed(base,'Vellum'),'Aurora').color).toBe('#ffffff')
})
it('keeps usage manual and hides everything in blackout',()=>{
  const credit={...emptyCredit,owner:'Test church'}
  const data={blank:false,text:'',look:base,credit:creditLine(credit)}
  const ui=render(<Slide data={data}/>)
  expect(ui.container.textContent).toContain('Test church')
  ui.rerender(<Slide data={{...data,blank:true}}/>)
  expect(ui.container.innerHTML).toBe('')
  ui.rerender(<Credits title="=test" value={credit} change={()=>{}}/>)
  expect(localStorage.getItem('levora.usage.v1')).toBeNull()
  fireEvent.click(ui.getByText('Log use'))
  const rows=JSON.parse(localStorage.getItem('levora.usage.v1')!)
  expect(rows).toHaveLength(1)
  expect(csv(rows)).toContain("'=test")
})
