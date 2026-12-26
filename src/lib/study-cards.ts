import type { Subject } from "./study-mode";

export const STUDY_CARDS: Record<Subject, readonly (readonly [string, string])[]> = {
  mathematics: [
    ["What is a prime number?", "An integer greater than 1 with exactly two positive divisors, 1 and itself."],
    ["What does the derivative measure?", "The instantaneous rate of change of a function."],
    ["What is the Pythagorean theorem?", "For a right triangle, a² + b² = c², where c is the hypotenuse."],
  ],
  physics: [
    ["What is momentum?", "Momentum is mass multiplied by velocity."],
    ["What does Newton's second law state?", "Net force equals mass times acceleration for constant mass."],
    ["What is kinetic energy?", "The energy of motion, equal to ½mv² in classical mechanics."],
  ],
  chemistry: [
    ["What is an atom?", "The smallest unit of an element that retains its chemical identity."],
    ["What is a covalent bond?", "A chemical bond in which atoms share electron pairs."],
    ["What does pH measure?", "The acidity or alkalinity of a solution based on hydrogen ion activity."],
  ],
  biology: [
    ["What is a cell?", "The basic structural and functional unit of living organisms."],
    ["What does DNA store?", "Genetic information used in the development and functioning of organisms."],
    ["What is photosynthesis?", "The process by which organisms use light energy to produce organic compounds."],
  ],
  history: [
    ["What was the Renaissance?", "A cultural movement beginning in Italy that renewed interest in classical learning and art."],
    ["What drove the Industrial Revolution?", "Mechanization, new energy sources and changes in manufacturing and transport."],
    ["What is a primary historical source?", "An original record or object from the period being studied."],
  ],
  geography: [
    ["What is climate?", "The long-term pattern of weather in a region."],
    ["What is a watershed?", "An area of land that drains water to a common outlet."],
    ["What is latitude?", "Angular distance north or south of the equator."],
  ],
  english: [
    ["What is a metaphor?", "A figure of speech that describes one thing as another to suggest a similarity."],
    ["What is a thesis statement?", "A sentence expressing the central claim of an essay."],
    ["What is a subordinate clause?", "A clause that cannot normally stand alone as a complete sentence."],
  ],
  programming: [
    ["What is a variable?", "A named binding used to refer to a value."],
    ["What is a function?", "A reusable unit of code that performs a task and may return a value."],
    ["What is a loop?", "A construct that repeats a block of code while a condition holds or over a collection."],
  ],
  business: [
    ["What is revenue?", "Income from sales before expenses are deducted."],
    ["What is profit?", "The amount remaining after expenses are subtracted from revenue."],
    ["What is market segmentation?", "Dividing a market into groups with shared characteristics or needs."],
  ],
  general: [
    ["What is a hypothesis?", "A proposed explanation that can be tested."],
    ["What is correlation?", "A statistical association between variables."],
    ["What is an inference?", "A conclusion drawn from evidence and reasoning."],
  ],
};
