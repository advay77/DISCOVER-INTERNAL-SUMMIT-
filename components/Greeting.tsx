'use client';

import { useEffect, useState } from 'react';

const say = (h: number) => (h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');

/**
 * "Good morning, Advay" in the viewer's own local time. The server renders the
 * summit's time zone (New York) so the first paint is never empty, then the
 * browser corrects it to the device clock.
 */
export function Greeting({ first, serverHour }: { first: string; serverHour: number }) {
  const [hour, setHour] = useState(serverHour);
  useEffect(() => {
    const tick = () => setHour(new Date().getHours());
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);
  return (
    <h1 className="display text-[28px] leading-tight text-ink sm:text-[36px]" suppressHydrationWarning>
      {say(hour)}, {first}
    </h1>
  );
}
