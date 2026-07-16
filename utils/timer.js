const Timer = {
  formatTime(ms) {
    if (ms < 0) ms = 0;
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const pad = (num) => num.toString().padStart(2, '0');
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  },

  startDisplayTimer(startTimestamp, callback) {
    callback(this.formatTime(Date.now() - startTimestamp));
    return setInterval(() => {
      callback(this.formatTime(Date.now() - startTimestamp));
    }, 1000);
  },

  startCountdownTimer(startTimestamp, durationMs, callback) {
    const tick = () => {
      const elapsed = Date.now() - startTimestamp;
      const remaining = durationMs - elapsed;
      if (remaining <= 0) {
        callback(this.formatTime(0), true); // true indicates expired
      } else {
        callback(this.formatTime(remaining), false);
      }
    };
    
    tick();
    return setInterval(tick, 1000);
  }
};

if (typeof self !== 'undefined') { self.Timer = Timer; }
if (typeof window !== 'undefined') { window.Timer = Timer; }
