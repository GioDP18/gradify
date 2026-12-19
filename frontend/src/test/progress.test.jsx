import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import axios from 'axios';
import TopProgressBar from '../components/common/TopProgressBar';
import { loadingProgress, trackRequests } from '../services/loadingProgress';
import { checkConnection } from '../services/connection';

vi.mock('../services/connection', () => ({ checkConnection: vi.fn() }));

const bar = (container) => container.querySelector('.evsu-progress');
const width = (container) => parseFloat(container.querySelector('.evsu-progress__bar').style.width);

afterEach(() => {
  while (loadingProgress.getActive() > 0) loadingProgress.done();
  vi.useRealTimers();
});

describe('top progress bar', () => {
  it('stays hidden for loads that finish quickly', () => {
    vi.useFakeTimers();
    const { container } = render(<TopProgressBar />);
    act(() => loadingProgress.start());
    act(() => vi.advanceTimersByTime(100));
    act(() => loadingProgress.done());
    act(() => vi.advanceTimersByTime(1000));
    expect(bar(container)).not.toHaveClass('is-visible');
  });

  it('appears, creeps toward 90%, then completes and fades', () => {
    vi.useFakeTimers();
    vi.mocked(checkConnection).mockResolvedValue('ok');
    const { container } = render(<TopProgressBar />);
    act(() => loadingProgress.start());
    act(() => vi.advanceTimersByTime(200));
    expect(bar(container)).toHaveClass('is-visible');
    const early = width(container);
    act(() => vi.advanceTimersByTime(3000));
    expect(width(container)).toBeGreaterThan(early);
    expect(width(container)).toBeLessThan(90);

    act(() => loadingProgress.done());
    expect(width(container)).toBe(100);
    act(() => vi.advanceTimersByTime(1000));
    expect(bar(container)).not.toHaveClass('is-visible');
  });

  it('does not blame the connection for a long wait when the connection is fine', async () => {
    vi.useFakeTimers();
    vi.mocked(checkConnection).mockResolvedValue('ok');
    render(<TopProgressBar />);
    act(() => loadingProgress.start());
    await act(() => vi.advanceTimersByTimeAsync(60000));
    expect(checkConnection).toHaveBeenCalled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('says the connection is slow only once it is measured to be, and takes the note back when it recovers', async () => {
    vi.useFakeTimers();
    vi.mocked(checkConnection).mockReset().mockResolvedValueOnce('slow').mockResolvedValueOnce('offline').mockResolvedValue('ok');
    render(<TopProgressBar />);
    act(() => loadingProgress.start());
    await act(() => vi.advanceTimersByTimeAsync(7000));
    expect(checkConnection).not.toHaveBeenCalled(); // short waits are never measured
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(screen.getByRole('status')).toHaveTextContent('Still loading. Your connection may be slow.');
    await act(() => vi.advanceTimersByTimeAsync(10000));
    expect(screen.getByRole('status')).toHaveTextContent('You are offline. Check your internet connection.');
    await act(() => vi.advanceTimersByTimeAsync(10000));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    vi.mocked(checkConnection).mockResolvedValue('slow');
    await act(() => vi.advanceTimersByTimeAsync(10000));
    expect(screen.getByRole('status')).not.toBeEmptyDOMElement();
    act(() => loadingProgress.done());
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('counts each HTTP request once, success or failure', async () => {
    const client = axios.create();
    trackRequests(client);
    let release;
    client.defaults.adapter = (config) => new Promise((resolve) => { release = () => resolve({ data: {}, status: 200, statusText: 'OK', headers: {}, config }); });
    const pending = client.get('/x');
    await vi.waitFor(() => expect(loadingProgress.getActive()).toBe(1));
    release();
    await pending;
    expect(loadingProgress.getActive()).toBe(0);

    client.defaults.adapter = (config) => Promise.reject(Object.assign(new Error('offline'), { config }));
    const failing = client.get('/y');
    await expect(failing).rejects.toThrow('offline');
    expect(loadingProgress.getActive()).toBe(0);
  });

  it('does not count a request sent with progress: false (the Chat page shows its own typing indicator)', async () => {
    const client = axios.create();
    trackRequests(client);
    let release;
    let started = false;
    client.defaults.adapter = (config) => new Promise((resolve) => { started = true; release = () => resolve({ data: {}, status: 200, statusText: 'OK', headers: {}, config }); });
    const quiet = client.post('/assistant/chat', {}, { progress: false });
    await vi.waitFor(() => expect(started).toBe(true));
    expect(loadingProgress.getActive()).toBe(0);
    release();
    await quiet;
    expect(loadingProgress.getActive()).toBe(0);

    // an ordinary request beside it is still counted, and its end is not thrown off by the quiet one
    const loud = client.get('/x');
    await vi.waitFor(() => expect(loadingProgress.getActive()).toBe(1));
    release();
    await loud;
    expect(loadingProgress.getActive()).toBe(0);
  });
});
