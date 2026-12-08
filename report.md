# LangGraph vs. CrewAI

LangGraph and CrewAI are open-source frameworks for building AI agent workflows. LangGraph organizes work around an explicit graph of steps and shared state. CrewAI organizes agent collaboration around roles and tasks, with Flows for coordinating the surrounding application.

| Feature | LangGraph | CrewAI |
| --- | --- | --- |
| Workflow structure | Nodes perform work, and edges determine which step runs next. | Crews group agents and tasks. Flows coordinate steps through events and routing. |
| Agent collaboration | Developers compose agents or functions into graph nodes and define how they share state. | Developers assign roles and tasks to agents and choose a process for running the crew. |
| State and recovery | A configured checkpointer saves graph state so execution can resume after an interruption. | Flows carry shared state and support persistence when configured. |
| Best fit | Workflows with explicit branching, retries, or approval steps. | Workflows where distinct agent roles and their outputs define the process. |

## Example

For a research brief, LangGraph could route a draft to a human reviewer and send it back to the research step if a source is missing. CrewAI could assign research, writing, and editing to separate agents, with a Flow coordinating their outputs.

Choose LangGraph when your main design problem is controlling where the workflow goes next. Choose CrewAI when you can describe the work most clearly as a team with distinct roles and tasks. This comparison is based on the official documentation.

## Official documentation

- [LangGraph: Thinking in LangGraph](https://docs.langchain.com/oss/javascript/langgraph/thinking-in-langgraph)
- [CrewAI: Crews](https://docs.crewai.com/en/concepts/crews)
- [CrewAI: Flows](https://docs.crewai.com/en/concepts/flows)
