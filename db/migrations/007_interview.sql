-- 007_interview: the Ask phase of a capture. The likes and dislikes that Joe confirmed (a chip
-- tap or his own words) and the count of the questions of the Interviewer, so a reload keeps
-- them. The shape is `Interview` of studio/interview-types.ts. Only an addition, so the code
-- that is live keeps working.
-- Down: alter table posts drop column interview;
alter table posts add column interview jsonb;
