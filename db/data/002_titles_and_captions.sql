-- 002: clean titles and captions of the 71 imported stops.
-- 1. The caption is the original Instagram caption (the old site lost the @handles and some characters).
-- 2. The title is the cafe name that the caption, the @handle or the old URL gives. When there is no
--    name, the title is a short description from the caption.
update posts p set caption = m.caption, updated_at = now()
from ig_media m where m.post_id = p.id and m.caption is not null and m.caption <> '';

update posts p set title = t.title, updated_at = now()
from (values
  ('2015-03-14-18-grams', '18 Grams'),
  ('2024-01-16-jingumae-4', 'Hipster coffee in Tokyo'),
  ('2024-01-16-koffee-mameya', 'Koffee Mameya'),
  ('2024-01-17-atelier-head-porter', 'Atelier Head Porter'),
  ('2024-01-18-another-excellent-stop-on-the-worldcoffeetour-this', 'Coffee, wine and donuts'),
  ('2024-01-18-glitch-coffee-roasters', 'Glitch Coffee & Roasters'),
  ('2024-01-19-大阪府済生会中津病院', 'Shipping container cafe, Nakazakicho'),
  ('2024-01-19-jingumae-4', 'Roaster cafe, Nakazakicho'),
  ('2024-01-20-muromachi-street', 'Sneaky wine and coffee bar'),
  ('2024-01-23-national-highway-route-148', 'On-slope flat whites'),
  ('2024-01-25-worldcoffeetour-still-alive-with-a-late-night-haku', 'Late-night roaster, Hakuba'),
  ('2024-01-27-atmos-ginza', 'Cafe at MUJI Ginza'),
  ('2024-01-28-final-entry-in-the-worldcoffeetour-japan-edition-t', 'Glitch Coffee & Roasters (the OG)'),
  ('2024-08-28-12', 'Coffeewerk + Press'),
  ('2024-11-13-1366', 'Fahrenheit Coffee'),
  ('2024-11-14-great-stop-on-the-worldcoffeetour-in-kensington-ma', 'Kensington Market stop'),
  ('2024-11-18-toronto-leg-of-the-trip-coming-to-a-close-one-last', 'Made Rite'),
  ('2024-11-21-east-river-esplanade', 'Coffee Check'),
  ('2024-11-23-105', 'Bklyn Macs'),
  ('2024-11-26-16', 'Art Shack Cafe Bar'),
  ('2024-11-26-gloomy-day-walk-on-the-worldcoffeetour-pairs-nicel', 'Coffee Project New York'),
  ('2024-11-27-orleans', 'Til Death'),
  ('2024-11-29-k-found-some-more-good-coffee-in-fidi-black-fox-wo', 'Black Fox Coffee'),
  ('2024-12-16-22', 'First stop in CDMX'),
  ('2024-12-17-162', 'Day two in CDMX'),
  ('2024-12-17-brown-caffeine-lab', 'Brown Caffeine Lab'),
  ('2024-12-18-1', 'The designey one'),
  ('2024-12-19-circuito-bicentenario', 'La Romana'),
  ('2024-12-21-calle-orquídea', 'Boulevard americano'),
  ('2024-12-24-extremely-charming-southern-alberta-stop-of-the-wo', 'Seeds'),
  ('2024-12-28-eagle-summit', 'Kicking Horse Cafe'),
  ('2024-12-30-cute-little-cafe-on-the-worldcpffeetour-in-inverme', 'Stolen Church'),
  ('2025-01-07-just-cause-iâm-home-doesnât-mean-the-coffee-posts-', 'Fife Bakery'),
  ('2025-01-16-beatty-street', 'Annabelle''s Coffee and Pastries'),
  ('2025-01-25-cute-little-redwood-city-stop-on-the-worldcoffeeto', 'The Baker Next Door'),
  ('2025-02-28-off-to-copper-mountain-for-the-first-ski-day-of-th', 'Lula Rose General'),
  ('2025-03-05-w-cafe', 'Tributary Coffee Roasters'),
  ('2025-03-06-1323', 'Coffee Bear'),
  ('2025-03-17-been-a-lil-silent-on-socials-this-week-as-iâve-bee', 'Dose Coffee'),
  ('2025-05-17-took-a-walk-through-slc-today-and-found-hallowedgr', 'Hallowed Grounds'),
  ('2025-07-06-whistler-classic-spot-on-the-worldcoffeetour-the-a', 'Alpine Cafe'),
  ('2025-07-18-great-lil-surprise-cafe-on-the-yyc-worldcoffeetour', 'I Love You Coffee Shop'),
  ('2025-08-16-ran-into-this-cafe-wandering-around-probably-the-b', 'Best logo on the tour'),
  ('2025-08-19-tinaaluu-now-firmly-arrived-we-started-off-the-day', 'The cafe by the hotel'),
  ('2025-08-21-latergram-post-from-our-last-day-in-santiago-pacec', 'Pace Coffee'),
  ('2025-08-28-first-good-coffee-iâve-had-in-a-hot-minute-goodnic', 'Goodnick Bar')
) as t(slug, title)
where p.slug = t.slug;

-- The cafe name follows the post title for the imported stops (one cafe for each stop).
update cafes c set name = p.title from posts p where p.cafe_id = c.id and p.status = 'published';
