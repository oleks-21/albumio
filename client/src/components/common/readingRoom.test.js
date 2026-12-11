import { render, screen } from '@testing-library/react';
import PageHeader from './PageHeader';
import Bookplate from './Bookplate';
import StampToast from './StampToast';

test('PageHeader shows the title as the page heading with its count and actions', () => {
  render(<PageHeader eyebrow="Reading room" title="Event albums" count="3 albums" actions={<button>New</button>} />);
  expect(screen.getByRole('heading', { level: 1, name: 'Event albums' })).toBeInTheDocument();
  expect(screen.getByText('3 albums')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'New' })).toBeInTheDocument();
});

test('Bookplate renders its title, body and action', () => {
  render(<Bookplate title="Nothing here yet" action={<button>Create</button>}>Start a book.</Bookplate>);
  expect(screen.getByRole('heading', { level: 2, name: 'Nothing here yet' })).toBeInTheDocument();
  expect(screen.getByText('Start a book.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Create' })).toBeInTheDocument();
});

test('StampToast stamps successes as a status and keeps errors as alerts', () => {
  const { rerender } = render(<StampToast toast={{ message: 'Saved', severity: 'success' }} onClose={() => {}} />);
  expect(screen.getByRole('status')).toHaveTextContent('Saved');
  rerender(<StampToast toast={{ message: 'Upload failed', severity: 'error' }} onClose={() => {}} />);
  expect(screen.getByRole('alert')).toHaveTextContent('Upload failed');
});
