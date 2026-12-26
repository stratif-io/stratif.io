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
    several: bool
    # Whether nothing at all is an answer.
    optional: bool = False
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
        answer = self._given(id, options)
        if len(answer) != 1:
            answer = [guess or options[0].value]
        self._keep(id=id, text=text, options=options, several=False, answer=answer)
        return answer[0]

    def several(
        self,
        id: str,
        text: str,
        options: list[Option],
        guess: list[str],
        optional: bool = False,
    ) -> list[str]:
        answer = self._given(id, options)
        is_none = optional and self._answers.get(id) == []
        if not answer and not is_none:
            answer = guess
        self._keep(
            id=id,
            text=text,
            options=options,
            several=True,
            optional=optional,
            answer=answer,
        )
        return answer

    def _given(self, id: str, options: list[Option]) -> list[str]:
        """Without those that are gone since: a setup can be searched again."""
        given = self._answers.get(id, [])
        return [option.value for option in options if option.value in given]

    def _keep(self, **question: object) -> None:
        self.questions.append(Question.model_validate(question))
