/* A fresh, short-lived worker for one listening position. */
'use strict';
importScripts('room-acoustics.js');
self.onmessage = ({data:{samples,rate,peak}}) => {
  try {
    self.postMessage({point:RoomAcoustics.analyse(samples, rate, peak)});
  } catch (error) {
    self.postMessage({code:error.message});
  } finally {
    samples.fill(0);
    self.close();
  }
};
