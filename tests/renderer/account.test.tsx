import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Account } from '../../src/renderer/src/pages/Account'

it('makes a profile on this computer one question at a time, and signs in to it', async () => {
  window.localStorage.clear()
  render(<Account />)
  fireEvent.click(screen.getByRole('button', { name: 'Use a local profile' }))
  fireEvent.click(screen.getByRole('button', { name: 'Create a local profile' }))
  const pass = 'only a test phrase'
  const answer = async (label: string, value: string, button = 'Continue'): Promise<void> => {
    fireEvent.change(await screen.findByLabelText(label), { target: { value } })
    if (label === 'New password') fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: button }))
  }
  await answer('Work email', 'ada@example.org')
  expect(await screen.findByText('Step 2 of 5')).toBeInTheDocument()
  await answer('Full name', 'Ada')
  await answer('Church or organization', 'Grace Chapel')
  await answer('Your role', 'Leader')
  await answer('New password', pass, 'Create account')
  fireEvent.click(await screen.findByRole('button', { name: 'I saved my code' }, { timeout: 15000 }))
  await answer('Work email', 'ada@example.org')
  await answer('Password', pass, 'Sign in')
  expect(await screen.findByRole('heading', { name: 'Ada' }, { timeout: 15000 })).toBeInTheDocument()
  expect(screen.getByText(/Local profile/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(await screen.findByRole('heading', { name: 'Sign in on this device' })).toBeInTheDocument()
}, 40000)
