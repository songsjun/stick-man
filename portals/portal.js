// What a portal may add. ad(next) goes on at once when there is nothing to show.
// build.mjs puts this into the packages only. The live site never loads it.
window.portal={
 paused:false,
 pause(on){this.paused=on;soundtrack.volume()},
 ad(next){next()}
}
