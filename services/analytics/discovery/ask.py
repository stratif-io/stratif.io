"""The questions of a search. Each one has an answer before anybody gives one."""

from pydantic import BaseModel


class Option(BaseModel):
    value: str
    label: str
    detail: str = ""


class Question(BaseModel):
    id: str
    text: str
    options: list[Option]
    # Several options can be chosen, and one is always enough.
    several: bool
    answer: list[str]


class Ask:
    """Answers with what people said, or else with the first guess.

    ``ask.one("website", "Which website?", options)`` gives a value, and keeps the
    question for the page. A question with a single option is not worth asking.
    """

    def __init__(self, answers: dict[str, list[str]]):
        self._answers = answers
        self.questions: list[Question] = []

    def one(
        self, id: str, text: str, options: list[Option], guess: str | None = None
    ) -> str:
        return self._answer(id, text, options, [guess or options[0].value], False)[0]

    def several(
        self, id: str, text: str, options: list[Option], guess: list[str]
    ) -> list[str]:
        return self._answer(id, text, options, guess, True)

    def _answer(
        self,
        id: str,
        text: str,
        options: list[Option],
        guess: list[str],
        several: bool,
    ) -> list[str]:
        given = self._answers.get(id, [])
        # An answer of last month may name something that is gone.
        answer = [option.value for option in options if option.value in given]
        if not answer or (len(answer) > 1 and not several):
            answer = guess
        if len(options) > 1:
            self.questions.append(
                Question(
                    id=id, text=text, options=options, several=several, answer=answer
                )
            )
        return answer
