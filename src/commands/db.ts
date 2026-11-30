import knex,{Knex} from 'knex'

export const db:Knex = knex({
    client:'pg',
    connection:{
        connectionString:process.env.DATABASE_URL,
        ssl:{rejectUnauthorized:false},
    },
    pool:{min:0,max:5},
})